/*
 * Flipper Infinite — browser flasher (WebUSB DFU).
 *
 * Fetches the newest .dfu from GitHub releases, validates it against the
 * flash map, then writes it through the STM32 ROM DFU bootloader.
 *
 * SAFETY: refuses to write anything that is not a DfuSe image targeting
 * 0x08000000, or that would run into the radio core (C2) region at 0x080D7000.
 */
const FLASH_BASE = 0x08000000;
const C2_START = 0x080d7000;
const MAX_IMAGE = C2_START - FLASH_BASE; // 880,640 bytes
const PAGE_SIZE = 4096;

const REPO = "Hubris-Network/flipper-infinite";

const logEl = document.getElementById("log");
const statusEl = document.getElementById("status");
const metaEl = document.getElementById("release-meta");
const flashBtn = document.getElementById("flash-btn");
const connectBtn = document.getElementById("connect-btn");

let release = null;
let dfuImage = null;
let device = null;
let iface = null;
let transferSize = 1024;

function log(msg, cls = "") {
  const line = document.createElement("div");
  line.className = "log-line " + cls;
  line.textContent = msg;
  logEl.appendChild(line);
  logEl.scrollTop = logEl.scrollHeight;
}

function setStatus(text, kind = "") {
  statusEl.textContent = text;
  statusEl.className = "status " + kind;
}

/* ---------------------------------------------------------------- release */

async function loadRelease() {
  setStatus("Fetching latest release…");
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!r.ok) throw new Error(`GitHub API ${r.status}`);
    release = await r.json();

    const asset = (release.assets || []).find((a) => a.name.endsWith(".dfu"));
    if (!asset) throw new Error("no .dfu asset in the latest release");

    metaEl.innerHTML =
      `<strong>${release.tag_name}</strong> · ${asset.name} · ` +
      `${(asset.size / 1024).toFixed(0)} KiB · ` +
      `<a href="${asset.browser_download_url}">direct link</a>`;

    if (asset.size > MAX_IMAGE) {
      setStatus(`Release image is ${asset.size} bytes — exceeds the 880,640-byte limit. Refusing.`, "bad");
      return;
    }

    // GitHub release assets are served from github.com / objects.githubusercontent.com
    // without CORS headers, so a direct fetch is blocked by the browser. Try the
    // release URL first, then fall back to the same-origin mirror.
    let buf = null;
    try {
      const r2 = await fetch(asset.browser_download_url);
      if (!r2.ok) throw new Error("HTTP " + r2.status);
      buf = await r2.arrayBuffer();
      log("downloaded from GitHub release");
    } catch (e) {
      log("GitHub asset blocked (CORS) � using site mirror", "bad");
      const r3 = await fetch("assets/firmware.dfu", { cache: "no-store" });
      if (!r3.ok) throw new Error("mirror unavailable: HTTP " + r3.status);
      buf = await r3.arrayBuffer();
      log("downloaded from site mirror");
    }
    dfuImage = parseDfu(new Uint8Array(buf));
    log(`release ${release.tag_name}: ${asset.name}, ${asset.size} bytes`);
    log(`image: ${dfuImage.size} bytes @ 0x${dfuImage.address.toString(16)}`);
    log("validation: fits below C2 (0x080D7000) ✓", "ok");

    setStatus("Ready — connect the Flipper in DFU mode.", "ok");
    connectBtn.disabled = false;
  } catch (e) {
    setStatus("Could not load release: " + e.message, "bad");
    log(e.stack || String(e), "bad");
  }
}

/* ------------------------------------------------------------------- DfuSe */

function parseDfu(bytes) {
  const magic = String.fromCharCode(...bytes.slice(0, 5));
  if (magic !== "DfuSe") throw new Error("not a DfuSe file");

  // locate the element by scanning for a flash-range target address
  let off = -1;
  for (let i = 0; i < Math.min(bytes.length - 8, 600); i++) {
    const a = bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16) | (bytes[i + 3] << 24);
    const ua = a >>> 0;
    if (ua >= 0x08000000 && ua < 0x08100000) {
      const sz = (bytes[i + 4] | (bytes[i + 5] << 8) | (bytes[i + 6] << 16) | (bytes[i + 7] << 24)) >>> 0;
      if (sz > 0 && sz <= bytes.length - (i + 8)) {
        off = i;
        break;
      }
    }
  }
  if (off < 0) throw new Error("no flash element found in .dfu");

  const address = (bytes[off] | (bytes[off + 1] << 8) | (bytes[off + 2] << 16) | (bytes[off + 3] << 24)) >>> 0;
  const size = (bytes[off + 4] | (bytes[off + 5] << 8) | (bytes[off + 6] << 16) | (bytes[off + 7] << 24)) >>> 0;

  if (address !== FLASH_BASE) throw new Error(`image targets 0x${address.toString(16)}, expected 0x08000000`);
  if (size > MAX_IMAGE) throw new Error(`image ${size} bytes exceeds limit ${MAX_IMAGE}`);

  return { address, size, data: bytes.slice(off + 8, off + 8 + size) };
}

/* -------------------------------------------------------------------- DFU */

async function connect() {
  try {
    device = await navigator.usb.requestDevice({ filters: [{ vendorId: 0x0483, productId: 0xdf11 }] });
    await device.open();
    if (device.configuration === null) await device.selectConfiguration(1);

    // interface 0, alternate 0 == internal flash
    iface = device.configuration.interfaces[0];
    await device.claimInterface(0);
    await device.selectAlternateInterface(0, 0);

    // DFU functional descriptor gives the transfer size
    for (const alt of iface.alternates) {
      const ex = alt.extra || [];
      for (let i = 0; i + 8 < ex.length; i++) {
        if (ex[i] === 9 && ex[i + 1] === 0x21) {
          transferSize = (ex[i + 5] << 8) | ex[i + 6];
        }
      }
    }
    if (!transferSize || transferSize > 4096) transferSize = 1024;

    log(`device connected — transfer size ${transferSize} bytes`, "ok");
    await clearStatus();
    flashBtn.disabled = false;
    setStatus("Device connected. Ready to flash.", "ok");
  } catch (e) {
    setStatus("Connect failed: " + e.message, "bad");
    log(String(e), "bad");
  }
}

const DFU_DNLOAD = 1, DFU_GETSTATUS = 3, DFU_CLRSTATUS = 4;

async function getStatus() {
  const r = await device.controlTransferIn({ requestType: "class", recipient: "interface", request: DFU_GETSTATUS, value: 0, index: 0 }, 6);
  const d = new Uint8Array(r.data.buffer);
  const status = d[0];
  const poll = d[1] | (d[2] << 8) | (d[3] << 16);
  const state = d[4];
  return { status, poll, state };
}

async function waitIdle(timeoutMs = 8000) {
  const t0 = performance.now();
  while (performance.now() - t0 < timeoutMs) {
    const s = await getStatus();
    if (s.status !== 0) throw new Error(`DFU error status ${s.status}`);
    if (s.state === 2 || s.state === 5) return;
    await new Promise((r) => setTimeout(r, Math.min(50, s.poll || 10)));
  }
  throw new Error("timeout waiting for DFU idle");
}

async function clearStatus() {
  try { await device.controlTransferOut({ requestType: "class", recipient: "interface", request: DFU_CLRSTATUS, value: 0, index: 0 }); } catch (_) {}
}

async function specialCommand(cmd, address) {
  const buf = new Uint8Array(5);
  buf[0] = cmd;
  buf[1] = address & 0xff;
  buf[2] = (address >> 8) & 0xff;
  buf[3] = (address >> 16) & 0xff;
  buf[4] = (address >> 24) & 0xff;
  await device.controlTransferOut({ requestType: "class", recipient: "interface", request: DFU_DNLOAD, value: 0, index: 0 }, buf);
  await waitIdle();
}

async function download(block, chunk) {
  await device.controlTransferOut({ requestType: "class", recipient: "interface", request: DFU_DNLOAD, value: block, index: 0 }, chunk);
  await waitIdle();
}

async function flash() {
  if (!dfuImage || !device) return;
  flashBtn.disabled = true;
  connectBtn.disabled = true;
  const t0 = performance.now();

  try {
    log("erasing…");
    for (let a = FLASH_BASE; a < FLASH_BASE + dfuImage.size; a += PAGE_SIZE) {
      await specialCommand(0x41, a);
    }
    log("erase complete");

    await specialCommand(0x21, FLASH_BASE);
    log("in write mode");

    let block = 2;
    let written = 0;
    for (let i = 0; i < dfuImage.size; i += transferSize) {
      const chunk = dfuImage.data.slice(i, Math.min(i + transferSize, dfuImage.size));
      await download(block++, chunk);
      written += chunk.length;
      const pct = ((written / dfuImage.size) * 100).toFixed(0);
      setStatus(`Writing ${pct}%  (${written}/${dfuImage.size} bytes)`);
      if (block % 16 === 0) log(`wrote ${written} bytes`);
    }

    // manifest + leave
    log("manifesting…");
    await device.controlTransferOut({ requestType: "class", recipient: "interface", request: DFU_DNLOAD, value: 0, index: 0 });
    await waitIdle(15000);
    await device.controlTransferOut({ requestType: "class", recipient: "interface", request: 0, value: 0, index: 0 });

    const secs = ((performance.now() - t0) / 1000).toFixed(1);
    setStatus(`Done in ${secs}s — device rebooting.`, "ok");
    log("flash complete", "ok");
  } catch (e) {
    setStatus("Flash failed: " + e.message, "bad");
    log(String(e.stack || e), "bad");
    await clearStatus().catch(() => {});
    flashBtn.disabled = false;
    connectBtn.disabled = false;
  }
}

connectBtn.addEventListener("click", connect);
flashBtn.addEventListener("click", flash);
loadRelease();
