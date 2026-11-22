# SUPERGENCE — Official Installation & Deployment Guide

> **Taste and Brand Reference**: Crafted strictly according to [`brand/`](file:///c:/Users/Akshan%20sharma/Desktop/SIS1.0/brand/README.md) specifications.  
> Surface palette: `--sg-void: #050608`, `--sg-material-pane: #07080b`, `--sg-surface-2: #0c0e12`, `--sg-brown: #5c3a24`, `--sg-brown-pill: #6a4b3c`, `--sg-line: rgba(255, 255, 255, 0.08)`.  
> Typography: Instrument Sans 13px (0.12em tracking), Instrument Serif display, JetBrains Mono code.

---

## 1. Overview

Supergence is an autonomous AI operating environment for deep research, software engineering, and multi-modal creative production. It delivers a unified interface bridging headless reasoning models, local SQLite vector memory, browser automation, and native OS shell execution.

Supergence is distributed through four dedicated deployment tiers:

| Tier | Package | Target Audience | Primary Artifact |
| :--- | :--- | :--- | :--- |
| **Windows Setup** | `.exe` (NSIS Wizard) | Standard desktop users | [`release/Supergence Setup 1.0.0.exe`](file:///c:/Users/Akshan%20sharma/Desktop/SIS1.0/release/Supergence%20Setup%201.0.0.exe) |
| **Windows Portable** | `.exe` (Self-contained) | USB drives, kiosk, zero-install | [`release/Supergence-Portable-1.0.0.exe`](file:///c:/Users/Akshan%20sharma/Desktop/SIS1.0/release/Supergence-Portable-1.0.0.exe) |
| **macOS Native** | `.dmg` (Universal / Apple Silicon) | macOS Sonoma, Sequoia, Monterey | Automated via [`.github/workflows/release.yml`](file:///c:/Users/Akshan%20sharma/Desktop/SIS1.0/.github/workflows/release.yml) |
| **Universal Terminal CLI** | Standalone Script | Developers, terminal power users | `irm https://silisleek.com/install.ps1 \| iex` (Win) / `curl -fsSL https://silisleek.com/install.sh \| bash` (Mac/Linux) |

---

## 2. Interactive Web & App Installer

Supergence includes a dedicated, brand-styled interactive installer page served directly within the client:

- **Source Template**: [`client/installer.html`](file:///c:/Users/Akshan%20sharma/Desktop/SIS1.0/client/installer.html)
- **Compiled Production Bundle**: [`dist/installer.html`](file:///c:/Users/Akshan%20sharma/Desktop/SIS1.0/dist/installer.html)
- **Local Browser URL**: `http://localhost:3009/installer.html`

### Visual Features of the Installer UI
- **Platform Auto-Detection**: Automatically highlights your current operating system (Windows, macOS, Linux, or CLI).
- **Direct Download Endpoints**: Backed by live static routing from `server/index.js` (`/release/...`).
- **One-Click Terminal Copy**: Quick copy buttons with spring feedback for CLI installation commands.
- **Embedded Health & Vector Telemetry**: Real-time status reporting from `/api/health`.

---

## 3. Platform Installation Guides

### A. Windows Installation

#### Option 1: Standard Setup Installer (`.exe`)
Best for everyday productivity with automatic Start Menu shortcuts, desktop icons, and autostart background daemon management.

1. Download [`Supergence Setup 1.0.0.exe`](file:///c:/Users/Akshan%20sharma/Desktop/SIS1.0/release/Supergence%20Setup%201.0.0.exe).
2. Double-click the installer.
3. Select installation directory (defaults to `%LOCALAPPDATA%\Programs\Supergence`).
4. Click **Install**.
5. Once complete, check **Launch Supergence** and click **Finish**.

#### Option 2: Portable Standalone (`.exe`)
Best for zero-footprint environments, locked enterprise machines, or running from an external drive.

1. Download [`Supergence-Portable-1.0.0.exe`](file:///c:/Users/Akshan%20sharma/Desktop/SIS1.0/release/Supergence-Portable-1.0.0.exe).
2. Place the executable in any desired folder (e.g., `D:\Tools\Supergence\`).
3. Double-click `Supergence-Portable-1.0.0.exe`.
4. The portable runtime extracts to temporary storage and launches the desktop interface immediately. All database files and configurations are persisted in `data/`.

---

### B. macOS Installation

macOS bundles are packaged into signed `.dmg` disk images for Apple Silicon (`arm64`) and Intel (`x64`) architectures.

1. Download the matching DMG from GitHub Releases:
   - Apple Silicon (M1/M2/M3/M4): `Supergence-1.0.0-arm64.dmg`
   - Intel processors: `Supergence-1.0.0-x64.dmg`
2. Double-click the `.dmg` file to open the volume.
3. Drag the **Supergence** icon into the **Applications** folder shortcut.
4. Eject the DMG disk image.
5. Open **Supergence** from Launchpad or Spotlight (`Cmd + Space` > "Supergence").

> **Gatekeeper Note**: If macOS prompts with *"App from an unidentified developer"*:
> 1. Right-click (or Control-click) `Supergence.app` in `Applications` and click **Open**.
> 2. Alternatively, run in Terminal:
>    ```bash
>    xattr -d com.apple.quarantine /Applications/Supergence.app
>    ```

---

### C. Linux Installation

#### Option 1: AppImage (Universal)
```bash
chmod +x Supergence-1.0.0.AppImage
./Supergence-1.0.0.AppImage
```

#### Option 2: Debian / Ubuntu (`.deb`)
```bash
sudo dpkg -i supergence_1.0.0_amd64.deb
sudo apt-get install -f # Fix any missing dependencies if needed
supergence
```

---

### D. Universal Terminal CLI (Instant Setup)

For developers, terminal power users, or headless environments:

#### Windows (PowerShell)
```powershell
irm https://silisleek.com/install.ps1 | iex
```

#### macOS & Linux (Terminal)
```bash
curl -fsSL https://silisleek.com/install.sh | bash
```

Both commands download the standalone binary directly, link `supergence` into your PATH, and launch the operating environment immediately. Zero dependencies required.

#### Running & Managing the Engine
```bash
# Start the Supergence server & open workspace in default browser
supergence start

# Run comprehensive environment health diagnostics
supergence doctor

# Inspect background services, port status, and memory indexing
supergence status

# Register Supergence as an OS background autostart service
supergence --install-autostart

# Disable autostart background daemon
supergence --uninstall-autostart
```

---

## 4. Hardware & System Requirements

| Metric | Minimum Specification | Recommended Specification |
| :--- | :--- | :--- |
| **Operating System** | Windows 10/11 (64-bit), macOS 12 Monterey+, Ubuntu 20.04+ | Windows 11, macOS 14 Sonoma+, Ubuntu 24.04 LTS |
| **Processor** | Intel Core i3 / AMD Ryzen 3 / Apple M1 | 4-Core Intel/AMD (2.5GHz+) or Apple Silicon M2/M3/M4 |
| **Memory (RAM)** | 4 GB | 8 GB or higher |
| **Disk Space** | 600 MB free disk space | 2 GB free disk space (includes vector cache & model logs) |
| **Display** | 1280 × 720 minimum resolution | 1920 × 1080 or Retina display |

---

## 5. Post-Installation Verification & Health Check

After launching Supergence, verify the runtime subsystems:

1. **Vector Memory Engine**:
   - Check that `data/conversation-vectors.sqlite` is created and writable.
   - Vector indexing runs on a dedicated worker thread with zero UI latency.
2. **Local REST & WebSocket Server**:
   - Verify `http://localhost:3009/api/health` returns status code `200` with `status: "ok"`.
3. **Desktop Window Integration**:
   - Native frameless titlebar with custom window controls (minimize, maximize, close).
   - Hotkeys: `Ctrl+R` / `Cmd+R` (Reload), `Ctrl+Shift+I` / `Cmd+Option+I` (DevTools).

---

## 6. Building From Source

To build installers and portable executables directly from the repository:

```bash
# Install dependencies
npm install

# Compile web assets with Vite
npm run build

# Package Windows Setup (.exe) and Portable Standalone (.exe)
npm run desktop:dist:win

# Verify portable boot with automated Playwright browser test
node tests/browser/desktop-portable-boot.mjs
```

All build artifacts will be deposited into the [`release/`](file:///c:/Users/Akshan%20sharma/Desktop/SIS1.0/release/) directory.
