<p align="center">
  <img src="docs/img/banner.svg" alt="Maestro — your music takes turns and comes back on its own" width="100%">
</p>

<p align="center">
  <a href="https://github.com/Fabio-araujo-silva/maestro/releases/latest/download/Maestro.zip"><img src="https://img.shields.io/badge/⬇_download-Maestro.zip-7c3aed?style=for-the-badge" alt="Download Maestro.zip"></a>
</p>

<p align="center"><a href="README.md">Português</a> · <b>English</b></p>

---

You're studying with a playlist on. Then you open a lecture, a video, a voice message… and have to go pause the music. And later remember to press play again.

**Maestro does it for you.** Tell it once where your music is — a YouTube, YouTube Music or Spotify Web tab… or the **Spotify desktop app**. From then on:

- 🎬 **Another sound started?** The music fades out smoothly and pauses.
- ⏯️ **It stopped?** The music resumes from the **exact spot**, fading back in to its normal volume.
- 🧠 **No surprises:** muted autoplay videos, notification blips and YouTube hover previews are ignored; music you paused yourself is never resumed; the music doesn't pop in between one video and the next.

<p align="center">
  <img src="docs/img/tela-popup-tocando.png" width="290" alt="Maestro popup with music playing">
  &nbsp;
  <img src="docs/img/tela-popup-pausado.png" width="290" alt="Maestro popup with music paused by a lecture">
</p>

> The interface follows your browser language (English and Brazilian Portuguese). Screenshots and the illustrated guides are in Portuguese, but the steps below are all you need.

## Install (about 3 minutes)

1. **Download** [Maestro.zip](https://github.com/Fabio-araujo-silva/maestro/releases/latest/download/Maestro.zip) and extract it (Windows: right-click → *Extract All*; Mac: double-click). Keep the `Maestro` folder somewhere permanent, like Documents — Chrome uses its files.
2. Open `chrome://extensions` and turn on **Developer mode** (top-right corner).
3. Click **Load unpacked** and choose the **`extensao`** folder inside the Maestro folder.
4. Pin Maestro (puzzle icon 🧩 → pin 📌). With your music playing, click the Maestro icon and choose **This tab**.

Done. Works on Chrome, Edge, Brave, Opera, Vivaldi and other Chromium browsers, on Windows, macOS and Linux.

### Spotify (and other) desktop apps

Chrome can't control other programs by itself. To control the Spotify **app**, install the small **helper** once (1 minute, no admin rights):

- **Windows:** in the Maestro folder, open `ajudante` → `windows` and double-click **`instalar.cmd`**. If Windows shows "Windows protected your PC", click **More info → Run anyway** (the script is open source and unsigned). Works with Spotify, Apple Music, Deezer, Amazon Music, TIDAL and any app shown in Windows' media controls.
- **macOS:** open Terminal, type `bash ` (with a space), drag `ajudante/mac/instalar.command` into the window and press Enter. The first time Maestro pauses Spotify, macOS asks whether Chrome may control Spotify — click **OK**. Works with Spotify and Apple Music.

Then choose **Spotify** in the Maestro popup.

## Highlights

- **Real fades** — volume moves along a decibel curve, also in the Spotify app (per-app volume on Windows, Spotify's own volume on macOS). If anything breaks mid-fade, the original volume is restored.
- **Detects any audio** — `<video>`/`<audio>` on any site and in iframes, `new Audio()` objects that never touch the page, players hidden in shadow DOM, plus games, calls and Web Audio through the tab's sound indicator.
- **Respects you** — press play on your music during a lecture and Maestro backs off until the lecture ends.
- **Grace period** — waits 1.5 s before resuming so music doesn't pop in between videos (configurable).
- **Duck mode** — lower the music instead of pausing it.
- **MV3-proof** — Chrome shuts idle service workers down; Maestro keeps itself awake during an interruption, persists its state and recovers on its own.
- **Private** — collects nothing and makes no network requests at all. See [privacy](docs/privacidade.md).
- **Shortcuts** — <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd> uses the current tab as music; <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>O</kbd> toggles Maestro.

## How it works

A content script in the page's main world watches every media element (including detached `new Audio()` objects and closed shadow roots, by wrapping `HTMLMediaElement.prototype.play`) and reports "playing with sound / stopped" through an isolated-world bridge. A pure state machine in the service worker (`idle → arming → pausing → paused → waiting → resuming`) decides when to act, filtering short sounds, muted media and Chrome's ~2 s "audible" echo. Tab sources are controlled in-page — through the site's own Media Session handlers when available, so the site UI stays in sync. Desktop apps are controlled through a Native Messaging host: Windows' Global System Media Transport Controls + Core Audio per-app volume (PowerShell + a small C# shim), or AppleScript via JavaScript for Automation on macOS.

Full write-up (in Portuguese, with diagrams): [docs/como-funciona.md](docs/como-funciona.md).

## Development

```bash
npm install
npm test               # unit tests (state machine with a fake clock, etc.)
npm run test:host      # Windows helper against a real silent media app; macOS helper in a JXA simulator
npm run test:e2e       # real Chrome for Testing + extension + real (muted) audio
npm run build          # dist/Maestro.zip
```

See [docs/desenvolvimento.md](docs/desenvolvimento.md).

## License

[MIT](LICENSE)
