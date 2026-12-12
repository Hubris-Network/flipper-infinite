<p align="center">
  <img src="media/banner.png" alt="Flipper Infinite" width="100%">
</p>

<h1 align="center">Flipper Infinite</h1>

<p align="center">
  Custom firmware for the Flipper Zero. Unlocked, restyled, rebuilt.
</p>

<p align="center">
  <img alt="version" src="https://img.shields.io/badge/version-1.0.1-c6ff00?style=flat-square">
  <img alt="api" src="https://img.shields.io/badge/API-88.34-c6ff00?style=flat-square">
  <img alt="licence" src="https://img.shields.io/badge/licence-GPLv3-c6ff00?style=flat-square">
  <img alt="target" src="https://img.shields.io/badge/target-f7-333?style=flat-square">
</p>

---

## Demo

<p align="center">
  <img src="media/demo.gif" alt="Flipper Infinite — boot, main menu, Sub-GHz analyzer, NFC" width="640">
</p>

<p align="center">
  <a href="https://flipperinfinite.hubrisnetwork.com/assets/demo.mp4">Full 15-second version (MP4)</a>
  &nbsp;·&nbsp;
  <a href="https://flipperinfinite.hubrisnetwork.com">flipperinfinite.hubrisnetwork.com</a>
</p>

Every frame is rendered from the firmware's own 128×64 bitmaps and its real
typeface — nothing is mocked up.

---

## What it is

A custom firmware for the Flipper Zero, carrying the Sub-GHz, NFC, RFID, Infrared
and quality-of-life improvements the official firmware leaves locked — plus this
project's own visual identity.

- **Sub-GHz** — regional TX restrictions removed, extended range, rolling-code
  save &amp; send, external CC1101 support, new frequency analyzer
- **NFC / RFID** — extended MIFARE dictionary, EMV parser, custom-UID cards,
  LFRFID and iButton fuzzers
- **Infrared** — full universal remote set, RCA protocol, external IR modules
- **QoL** — custom device name, BadKB (BadUSB over Bluetooth), desktop clock, PIN lock
- **Visual identity** — custom icons, animated menu tiles, and *Infinite Sans*,
  a hand-drawn 1-bit typeface

## Screens

| Boot | Main menu | Sub-GHz | NFC |
|---|---|---|---|
| ![boot](media/screen-boot.png) | ![menu](media/screen-menu.png) | ![subghz](media/screen-subghz.png) | ![nfc](media/screen-nfc.png) |

## Demo

A 15 second motion piece, rendered directly from the firmware's own 128×64
bitmaps and its real typeface:

[`media/demo.mp4`](media/demo.mp4) · [`media/demo.webm`](media/demo.webm)

## Install

1. Download `flipper-z-f7-update-1.0.1.tgz` from [Releases](../../releases)
2. Insert the microSD card
3. Open **qFlipper** → *Install from file*
4. Select the `.tgz` and confirm

> **Important:** never flash an image larger than **880,640 bytes**. The firmware
> must stay below the radio core (C2) region at `0x080D7000`, or the device will
> require SWD recovery.

## Build facts

| | |
|---|---|
| Version | 1.0.1 |
| Target | f7 (Flipper Zero) |
| API | 88.34 |
| Image size | 872,356 bytes |
| C2 boundary | 880,640 bytes (`0x080D7000`) |
| Headroom | 8,252 bytes |

## Website

**https://flipperinfinite.hubrisnetwork.com**

The site source and deployment configuration are intentionally not part of this
repository.

## Licence

Distributed under the **GNU GPLv3**. See [LICENSE](LICENSE). Copyright notices in
individual source files are retained; redistributing a build requires making the
corresponding source available.

*Infinite Sans* and the icon set are original work by this project.

> Sub-GHz transmission outside your region's permitted bands is illegal in most
> jurisdictions. The restriction is lifted in this build; using it is your
> responsibility.
