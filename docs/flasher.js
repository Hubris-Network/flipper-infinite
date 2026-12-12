/*
 * Flipper Infinite - browser flasher (WebUSB DFU)
 *
 * Follows the sequence dfu-util uses for DfuSe, which the STM32 ROM bootloader
 * actually accepts:
 *   getStatus -> setAddress(0x21) -> erasePage(0x41) per page ->
 *   setAddress -> block 2..N of wTransferSize -> zero-length manifest -> detach
 */
const FLASH_BASE = 0x08000000;
const C2_START = 0x080d7000;
const MAX_IMAGE = C2_START - FLASH_BASE;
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
let transferSize = 2048;
let lastState = null;

const DFU_DNLOAD = 1;
const DFU_GETSTATUS = 3;
const DFU_CLRSTATUS = 4;
const DFU_DETACH = 0;
const DFU_ABORT = 6;

function log(msg, cls) {
  const line = document.createElement("div");
  line.className = "log-line " + (cls || "");
  line.textContent = msg;
  logEl.appendChild(line);
  logEl.scrollTop = logEl.scrollHeight;
}

function setStatus(text, kind) {
  statusEl.textContent = text;
  statusEl.className = "status " + (kind || "");
}

function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

async function loadRelease() {
  setStatus("Fetching latest release...");
  try {
    const r = await fetch("https://api.github.com/repos/" + REPO + "/releases/latest", {
      headers: { Accept: "application/vnd.github+json" }
    });
    if (!r.ok) throw new Error("GitHub API " + r.status);
    release = await r.json();

    const asset = (release.assets || []).find(function (a) { return a.name.endsWith(".dfu"); });
    if (!asset) throw new Error("no .dfu asset in the latest release");

    metaEl.innerHTML =
      "<strong>" + release.tag_name + "</strong> &middot; " + asset.name + " &middot; " +
      Math.round(asset.size / 1024) + " KiB &middot; " +
      '<a href="' + asset.browser_download_url + '">direct link</a>';

    if (asset.size > MAX_IMAGE) {
      setStatus("Release image is " + asset.size + " bytes - over the 880,640 limit. Refusing.", "bad");
      return;
    }

    let buf = null;
    try {
      const r2 = await fetch(asset.browser_download_url);
      if (!r2.ok) throw new Error("HTTP " + r2.status);
      buf = await r2.arrayBuffer();
      log("downloaded from GitHub release");
    } catch (e) {
      log("GitHub asset blocked (CORS) - using site mirror");
      const r3 = await fetch("assets/firmware.dfu", { cache: "no-store" });
      if (!r3.ok) throw new Error("mirror unavailable: HTTP " + r3.status);
      buf = await r3.arrayBuffer();
      log("downloaded from site mirror");
    }

    dfuImage = parseDfu(new Uint8Array(buf));
    log("image: " + dfuImage.size + " bytes @ 0x" + dfuImage.address.toString(16));
    log("validation: fits below C2 (0x080D7000)", "ok");

    setStatus("Ready - connect the Flipper in DFU mode.", "ok");
    connectBtn.disabled = false;
  } catch (e) {
    setStatus("Could not load release: " + e.message, "bad");
    log(String(e.stack || e), "bad");
  }
}

function parseDfu(bytes) {
  const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4]);
  if (magic !== "DfuSe") throw new Error("not a DfuSe file");

  let off = -1;
  const limit = Math.min(bytes.length - 8, 600);
  for (let i = 0; i < limit; i++) {
    const a = (bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16) | (bytes[i + 3] << 24)) >>> 0;
    if (a >= 0x08000000 && a < 0x08100000) {
      const sz = (bytes[i + 4] | (bytes[i + 5] << 8) | (bytes[i + 6] << 16) | (bytes[i + 7] << 24)) >>> 0;
      if (sz > 0 && sz <= bytes.length - (i + 8)) { off = i; break; }
    }
  }
  if (off < 0) throw new Error("no flash element found in .dfu");

  const address = (bytes[off] | (bytes[off + 1] << 8) | (bytes[off + 2] << 16) | (bytes[off + 3] << 24)) >>> 0;
  const size = (bytes[off + 4] | (bytes[off + 5] << 8) | (bytes[off + 6] << 16) | (bytes[off + 7] << 24)) >>> 0;

  if (address !== FLASH_BASE) throw new Error("targets 0x" + address.toString(16) + ", expected 0x08000000");
  if (size > MAX_IMAGE) throw new Error("image " + size + " bytes exceeds limit " + MAX_IMAGE);

  return { address: address, size: size, data: bytes.slice(off + 8, off + 8 + size) };
}

function ioIn(request, length) {
  return device.controlTransferIn(
    { requestType: "class", recipient: "interface", request: request, value: 0, index: 0 }, length);
}

async function ioOut(request, value, data) {
  const r = await device.controlTransferOut(
    { requestType: "class", recipient: "interface", request: request, value: value, index: 0 }, data);
  if (r.status !== "ok") throw new Error("control transfer " + r.status);
  return r;
}

let statusDumps = 0;

function hex(d) {
  let s = "";
  for (let i = 0; i < d.byteLength; i++) s += d.getUint8(i).toString(16).padStart(2, "0") + " ";
  return s.trim() || "(empty)";
}

async function getStatus() {
  const r = await ioIn(DFU_GETSTATUS, 6);
  if (r.status !== "ok") throw new Error("GETSTATUS transfer " + r.status);
  const d = r.data;
  const st = {
    len: d.byteLength,
    status: d.byteLength > 0 ? d.getUint8(0) : -1,
    poll: d.byteLength > 3 ? (d.getUint8(1) | (d.getUint8(2) << 8) | (d.getUint8(3) << 16)) : 0,
    state: d.byteLength > 4 ? d.getUint8(4) : -1,
  };
  lastState = st.state;
  // dump the first few and anything that is not a legal DFU state
  if (statusDumps < 6 || st.state > 10 || st.state < 0) {
    if (statusDumps < 40) {
      log("GETSTATUS [" + st.len + "B] " + hex(d) + "  -> bStatus=" + st.status + " bState=" + st.state + " poll=" + st.poll);
      statusDumps++;
    }
  }
  return st;
}

async function clearStatus() {
  try { await ioOut(DFU_CLRSTATUS, 0); } catch (e) { /* ignore */ }
}

async function waitIdle(timeoutMs) {
  const t0 = performance.now();
  const max = timeoutMs || 15000;
  let aborts = 0;
  while (performance.now() - t0 < max) {
    const s = await getStatus();
    if (s.state === 2) return s;                       // dfuIDLE
    if (s.state === 5) return s;                       // dfuDNLOAD_IDLE
    if (s.state === 10) {                              // dfuERROR -> clear and retry
      log("dfuERROR (bStatus " + s.status + ") - clearing");
      await clearStatus();
      await sleep(40);
      continue;
    }
    if (s.state === 9) {                               // dfuUPLOAD_IDLE -> abort back to dfuIDLE
      if (aborts++ < 3) {
        log("device in upload-idle - aborting to dfuIDLE");
        try { await ioOut(DFU_ABORT, 0); } catch (e) { /* ignore */ }
        await sleep(40);
        continue;
      }
    }
    await sleep(Math.min(500, Math.max(10, s.poll)));
  }
  throw new Error("timeout waiting for idle (last state " + lastState + ")");
}

async function xfer(label, fn) {
  try {
    return await fn();
  } catch (e) {
    log(label + " stalled (" + e.message + ") - clearing status and retrying");
    await clearStatus();
    await sleep(60);
    return await fn();
  }
}

async function specialCommand(label, cmd, address) {
  const buf = new Uint8Array(5);
  buf[0] = cmd;
  buf[1] = address & 0xff;
  buf[2] = (address >> 8) & 0xff;
  buf[3] = (address >> 16) & 0xff;
  buf[4] = (address >> 24) & 0xff;
  await xfer(label, function () { return ioOut(DFU_DNLOAD, 0, buf); });
  await waitIdle();
}

async function connect() {
  try {
    device = await navigator.usb.requestDevice({ filters: [{ vendorId: 0x0483, productId: 0xdf11 }] });
    await device.open();
    if (device.configuration === null) await device.selectConfiguration(1);

    const iface = device.configuration.interfaces[0];
    for (const alt of iface.alternates) {
      const ex = alt.extra || [];
      for (let i = 0; i + 8 < ex.length; i++) {
        if (ex[i] === 9 && ex[i + 1] === 0x21) {
          const ts = (ex[i + 5] << 8) | ex[i + 6];
          if (ts >= 64 && ts <= 4096) transferSize = ts;
        }
      }
    }

    await device.claimInterface(iface.interfaceNumber);
    await device.selectAlternateInterface(iface.interfaceNumber, 0);

    await waitIdle(3000);
    await clearStatus();

    log("connected - wTransferSize " + transferSize, "ok");
    flashBtn.disabled = false;
    setStatus("Device connected. Ready to flash.", "ok");
  } catch (e) {
    setStatus("Connect failed: " + e.message, "bad");
    log(String(e.stack || e), "bad");
  }
}

async function flash() {
  if (!dfuImage || !device) return;
  flashBtn.disabled = true;
  connectBtn.disabled = true;
  const t0 = performance.now();

  try {
    log("erasing " + Math.ceil(dfuImage.size / PAGE_SIZE) + " pages...");
    for (let a = FLASH_BASE; a < FLASH_BASE + dfuImage.size; a += PAGE_SIZE) {
      await specialCommand("erase " + a.toString(16), 0x41, a);
    }
    log("erase complete", "ok");

    await specialCommand("set address", 0x21, FLASH_BASE);
    log("in write mode", "ok");

    let block = 2;
    let written = 0;
    while (written < dfuImage.size) {
      const remaining = dfuImage.size - written;
      const n = Math.min(transferSize, remaining);
      let chunk = dfuImage.data.subarray(written, written + n);

      if (n < transferSize) {
        const padded = new Uint8Array(transferSize).fill(0xff);
        padded.set(chunk, 0);
        chunk = padded;
      }

      const at = written;
      const blk = block;
      await xfer("block " + blk + " @" + at, function () { return ioOut(DFU_DNLOAD, blk, chunk); });
      await waitIdle();

      written += n;
      block++;
      const pct = ((written / dfuImage.size) * 100).toFixed(0);
      setStatus("Writing " + pct + "%  (" + written + "/" + dfuImage.size + " bytes)");
      if (block % 32 === 0) log("wrote " + written + " bytes");
    }

    log("manifesting...");
    await xfer("manifest", function () { return ioOut(DFU_DNLOAD, 0); });
    try { await waitIdle(20000); } catch (e) { log("manifest poll timed out (often fine)"); }

    try { await ioOut(DFU_DETACH, 0); } catch (e) { /* ignore */ }
    try { await device.releaseInterface(0); } catch (e) { /* ignore */ }
    try { await device.close(); } catch (e) { /* ignore */ }

    const secs = ((performance.now() - t0) / 1000).toFixed(1);
    setStatus("Done in " + secs + "s - device rebooting.", "ok");
    log("flash complete", "ok");
  } catch (e) {
    setStatus("Flash failed: " + e.message, "bad");
    log(String(e.stack || e), "bad");
    log("last DFU state: " + lastState + " - use qFlipper to recover if needed", "bad");
    await clearStatus();
    flashBtn.disabled = false;
    connectBtn.disabled = false;
  }
}

connectBtn.addEventListener("click", connect);
flashBtn.addEventListener("click", flash);
loadRelease();
