# ⬇️ TurboDown

[![Version](https://img.shields.io/github/v/release/danilobrayann/TurboDown?label=version&color=8b5cf6)](https://github.com/danilobrayann/TurboDown/releases)
[![Platform](https://img.shields.io/badge/platform-Windows-0078d4)]()
[![License](https://img.shields.io/badge/license-GPL--3.0-blue)](LICENSE)
[![Electron](https://img.shields.io/badge/Electron-latest-47848F?logo=electron&logoColor=white)]()

<p align="center">
  <strong>A modern desktop app to watch, download and organize YouTube videos, music and playlists — plus Telegram cloud storage.</strong><br>
  Built with Electron, glassmorphism design, customizable gradient themes and desktop wallpaper support.
</p>

<p align="center">
  <img src="assets/turbodown-preview.jpg.webp" alt="TurboDown Preview" width="800">
</p>

<p align="center">
  <a href="#-features">Features</a> •
  <a href="#-quick-install-1-click">Install</a> •
  <a href="#-building-the-exe">Build</a> •
  <a href="#-usage">Usage</a> •
  <a href="#-cloud-storage">Cloud</a> •
  <a href="README.pt-BR.md">🇧🇷 Português</a>
</p>

---

## ✨ Features

### 🎬 Watching & Browsing
- **Embedded YouTube player** — browse and watch directly inside the app at full HD, filling 100% of the window.
- **Cinema / fullscreen mode** — hide the sidebar with one click for an immersive experience.
- **Built-in Google web browser** — independent tabs, address bar with web search, locally saved bookmarks and history.
  - Private tabs use a temporary session: no history, data wiped when the last private tab closes.
  - Basic **ad/tracker shields** with one-click toggle.
  - One-click shortcuts to Internet Archive, Jamendo, LibriVox, DistroWatch, Goalzen and more.
- **Extra tabs**: Wallpapers HD, Goalzen, Pluto TV, YouTube Music, Gemini and Twitch — each with persistent sessions and navigation controls.
- **Redes + 1.000** — shortcuts to social networks, streaming, music and collaborative whiteboards (FigJam, Miro-style tools, Canva Whiteboards, etc.) plus Brazilian marketplaces (Mercado Livre, KaBuM!, Amazon, Shopee...).

### ⬇️ Smart Downloads
- **Up to 4K (2160p) and 1440p** video, plus 1080p/720p and audio-only formats (MP3, M4A, Opus).
- **Sequential queue** with pause, resume (partial downloads continue where they left off), cancel and retry.
- **Automatic folder organization**:
  - Videos → `Downloads/Videos/`
  - Music → `Downloads/Music/`
  - Playlists → `Downloads/Playlists/[Playlist Name]/` with numbered tracks (`01 - Song.mp3`...)
- **Dynamic progress bar** that shifts colors as the percentage grows.
- **Playlist item count preview** before starting.
- **Native notification + sound** on completion, with "Open folder" / "Play" buttons.
- **Human-readable errors** — connection, unavailable quality, permissions and missing FFmpeg are explained in plain language.

### ☁️ Cloud Storage (Nuvem)
- **Nuvem 1 — Telegram Bot API**: upload/download files to a private Telegram group via bot.
- **Nuvem 2 — MTProto**: personal-account cloud for files up to ~2 GB.
- **Automatic folder watch** — new files in watched folders are uploaded automatically.
- **Resumable downloads** — interrupted cloud downloads continue where they stopped.
- Large files are split into ≤19 MB parts so everything round-trips through the Bot API limit.
- Copy links, send copies, bulk download, trash and folder zip — all from the Cloud tab.

### 🎨 Customization
- **7 theme presets**: Dark, AMOLED (true black), Midnight, Ocean, Forest, Sunset and Light.
- Custom gradients (angle + two colors), glassmorphism blur/opacity controls.
- **Desktop wallpaper as app background** (`.jpg`, `.png`, `.webp`) or transparent mode.
- **Cover-art tinting** — the sidebar, titlebar and dashboard glow take the dominant color of the playing track's cover, with an intensity slider in Settings → Appearance.
- Micro-animations on action buttons.

### 🛠️ Reliability
- **Auto-update** via GitHub Releases (`latest.yml`) — installed via Setup updates itself.
- **Diagnostics panel** — check yt-dlp/FFmpeg versions, update yt-dlp in-app, check free disk space and TurboDown updates.
- **Download history**, scheduling and speed limit controls.

---

## ⚡ Quick Install (1 Click)

No manual terminal setup needed — the project ships with a batch installer.

1. Open the project folder.
2. Double-click:
   ```text
   instalar.bat
   ```
3. The installer will:
   - ✅ Pull the latest changes from the configured Git branch (local changes are preserved).
   - ✅ Check and configure **Node.js**.
   - ✅ Generate the official **TurboDown icon** (`assets\icon.ico`).
   - ✅ Install Electron dependencies (`npm install`).
   - ✅ Build and open the native Windows installer.
   - ✅ Install the app, create Desktop/Start Menu shortcuts and launch TurboDown.

> **Note:** auto-update requires the project to be a Git clone with a configured remote branch.
> For already-compiled releases, just grab `TurboDown-Setup-x.y.z.exe` from [Releases](https://github.com/danilobrayann/TurboDown/releases).

---

## 📦 Building the .exe

To build a standalone Windows executable:

1. Double-click `construir.bat` and choose:
   - **Option 1 — Direct Native Executable (recommended)**: produces `dist\win-unpacked\TurboDown.exe`, no admin rights needed.
   - **Option 2 — Full Setup Installer**: produces `TurboDown-Setup-x.y.z.exe` in `dist\` (run as Administrator if needed).

Or manually:

```powershell
npm install
npm run build:win
```

---

## 🎮 Usage

### Watch videos
- The app opens on the YouTube homepage. Paste any link in the address bar or type a search and press **Enter**.
- `‹` `›` navigate history · `↻` reload · `🏠` home · `⛶` cinema mode.

### Music tab
- Click **♫ Music** in the sidebar to open YouTube Music inside TurboDown.

### Downloads
- While watching, click **⬇ Download** next to the address bar for quick format selection.
- Or open **⬇️ Downloads**, paste a video/playlist link, pick a format (up to 4K, MP3...) and click **Download**.
- Change the save folder anytime with **📁 Change folder**.

### Cloud (Nuvem)
- Open **☁️ Nuvem** in the sidebar, connect your Telegram bot token (Nuvem 1) or MTProto session (Nuvem 2), then upload/download/move files between your PC and the cloud.

### Themes
- **⚙️ Settings** → choose a preset, customize gradient colors/angle, adjust glass blur & opacity, or pick a desktop wallpaper as background.
- **Interface**: switch between the **Classic** UI and the **React (beta)** UI.
- **Cover tint intensity**: slider under Appearance controls how strongly the sidebar/titlebar take the album-art color.

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl + L` | Focus the current browser address bar |
| `Ctrl + T` | New tab (Google Web) |
| `Ctrl + Shift + N` | New private tab |
| `Ctrl + W` | Close current tab |
| `Ctrl + G` | Open Google Web tab |
| `Ctrl + D` | Open Downloads tab |
| `Ctrl + ,` | Open Settings |
| `Enter` | Load video / run search |
| `Esc` | Close modals |

---

## 📁 Project Scripts

| File | Purpose |
| :--- | :--- |
| **`instalar.bat`** | ⭐ Main installer — prepares deps, builds and opens the Windows Setup. |
| **`iniciar.bat`** | Quick dev launcher. |
| **`construir.bat`** | Compiles the app and generates the `.exe` in `dist\`. |
| **`gerar-icone.bat`** | Generates `assets\icon.ico` via .NET script. |
| **`atualizar-ytdlp.bat`** | Updates yt-dlp to the latest release. |

---

## 🛠️ Requirements (Manual, Optional)

The prebuilt installer needs nothing else. For manual/dev setup:

1. **Node.js** 18+ — [nodejs.org](https://nodejs.org/)
2. **yt-dlp** — [github.com/yt-dlp/yt-dlp/releases](https://github.com/yt-dlp/yt-dlp/releases)
3. **FFmpeg** — required for MP3 extraction and 1080p+ merging (`winget install Gyan.FFmpeg`)
4. **Rust + MSVC C++ Build Tools** — only for compiling the bundled `ytm-rs` upstream code

---

## ❓ Troubleshooting

- **Downloads fail with "file is too big" on the cloud** — files uploaded before v2.22.1 used 45 MB parts that exceed the Bot API's 20 MB download limit. Re-upload them with the current version.
- **Sidebar doesn't tint** — make sure a track is actually *playing* (not paused) and has cover art. Adjust the intensity slider in Settings → Appearance.
- **yt-dlp errors** — run `atualizar-ytdlp.bat` or use the in-app update; YouTube changes frequently break old versions.
- **"Access denied" / cache errors** — close and reopen the app; Chromium cache lives in `%LOCALAPPDATA%\TurboDown\Cache`.

---

## 📄 License

GPL-3.0-only. Bundled `ytm-rs` code keeps its original license and notices.

---

<p align="center">
  Made with ☕ by <a href="https://github.com/danilobrayann">danilobrayann</a> ·
  <a href="README.pt-BR.md">Versão em Português</a>
</p>
