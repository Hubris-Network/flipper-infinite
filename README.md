<p align="center">
  <img src="docs/assets/banner-1280x640.png" alt="Flipper Infinite" width="100%">
</p>

<h1 align="center">Flipper Infinite</h1>

<p align="center">
  Custom firmware for the Flipper Zero. Unlocked, restyled, rebuilt.
</p>

<p align="center">
  <img alt="version" src="https://img.shields.io/badge/version-1.0.0-c6ff00?style=flat-square">
  <img alt="api" src="https://img.shields.io/badge/API-88.34-c6ff00?style=flat-square">
  <img alt="licence" src="https://img.shields.io/badge/licence-GPLv3-c6ff00?style=flat-square">
  <img alt="target" src="https://img.shields.io/badge/target-f7-333?style=flat-square">
</p>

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
| ![boot](docs/assets/screen-boot.png) | ![menu](docs/assets/screen-menu.png) | ![subghz](docs/assets/screen-subghz.png) | ![nfc](docs/assets/screen-nfc.png) |

## Demo

A 15 second motion piece, rendered directly from the firmware's own 128×64
bitmaps and its real typeface:

[`docs/assets/demo.mp4`](docs/assets/demo.mp4) · [`docs/assets/demo.webm`](docs/assets/demo.webm)

## Install

1. Download `flipper-z-f7-update-1.0.0.tgz` from [Releases](../../releases)
2. Insert the microSD card
3. Open **qFlipper** → *Install from file*
4. Select the `.tgz` and confirm

> **Important:** never flash an image larger than **880,640 bytes**. The firmware
> must stay below the radio core (C2) region at `0x080D7000`, or the device will
> require SWD recovery.

## Build facts

| | |
|---|---|
| Version | 1.0.0 |
| Target | f7 (Flipper Zero) |
| API | 88.34 |
| Image size | 872,356 bytes |
| C2 boundary | 880,640 bytes (`0x080D7000`) |
| Headroom | 8,252 bytes |

## Website

The project page lives in [`docs/`](docs/) and is served by GitHub Pages.
Enable it under **Settings → Pages → Deploy from branch → `main` / `/docs`**.

## Licence

Distributed under the **GNU GPLv3**. See [LICENSE](LICENSE). Copyright notices in
individual source files are retained; redistributing a build requires making the
corresponding source available.

*Infinite Sans* and the icon set are original work by this project.

> Sub-GHz transmission outside your region's permitted bands is illegal in most
> jurisdictions. The restriction is lifted in this build; using it is your
> responsibility.
