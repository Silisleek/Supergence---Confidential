#!/usr/bin/env bash
# ==============================================================================
# SUPERGENCE — macOS & Linux Sovereign Desktop & CLI Installer
# Usage:
#   curl -fsSL https://silisleek.com/install.sh | bash
#   or:
#   curl -fsSL http://localhost:3009/install.sh | bash
# ==============================================================================

set -euo pipefail

BOLD="\033[1m"
GREEN="\033[32m"
YELLOW="\033[33m"
BROWN="\033[38;2;92;58;36m"
GRAY="\033[90m"
RESET="\033[0m"

echo -e "\n${BOLD}=======================================================${RESET}"
echo -e "${BOLD}  S U P E R G E N C E${RESET}"
echo -e "${GRAY}  Autonomous AI Operating Environment (v1.0.0)${RESET}"
echo -e "${BOLD}=======================================================${RESET}\n"

OS="$(uname -s)"
ARCH="$(uname -m)"
VERSION="1.0.0"
LOCAL_HOST="${SUPERGENCE_HOST:-http://127.0.0.1:3009}"
REMOTE_HOST="https://silisleek.com/downloader"
FALLBACK_HOST="https://github.com/supergence/supergence/releases/download/v${VERSION}"

case "$ARCH" in
  x86_64|amd64) ARCH_NORMAL="x64" ;;
  arm64|aarch64) ARCH_NORMAL="arm64" ;;
  *)
    echo "Unsupported CPU architecture: $ARCH"
    exit 1
    ;;
esac

echo -e "  Platform detected: ${BOLD}$OS ($ARCH_NORMAL)${RESET}"

BIN_DIR="$HOME/.local/bin"
mkdir -p "$BIN_DIR"

if [ "$OS" = "Darwin" ]; then
  DMG_NAME="Supergence-${VERSION}-${ARCH_NORMAL}.dmg"
  TMP_DMG="/tmp/${DMG_NAME}"
  
  URLS=(
    "${LOCAL_HOST}/downloader/${DMG_NAME}"
    "${LOCAL_HOST}/release/${DMG_NAME}"
    "${REMOTE_HOST}/${DMG_NAME}"
    "${FALLBACK_HOST}/${DMG_NAME}"
  )
  
  DOWNLOAD_OK=false
  for URL in "${URLS[@]}"; do
    echo -e "  Attempting package download from: ${GRAY}${URL}${RESET}..."
    if curl -fL --max-time 15 --progress-bar -o "$TMP_DMG" "$URL"; then
      if [ -f "$TMP_DMG" ] && [ $(wc -c <"$TMP_DMG") -gt 1000000 ]; then
        DOWNLOAD_OK=true
        break
      fi
    fi
  done
  
  if [ "$DOWNLOAD_OK" = true ]; then
    echo -e "  Mounting disk image..."
    MOUNT_DIR=$(mktemp -d -t supergence-mnt)
    hdiutil attach "$TMP_DMG" -mountpoint "$MOUNT_DIR" -nobrowse -quiet
    
    echo -e "  Installing to /Applications/Supergence.app..."
    rm -rf /Applications/Supergence.app
    cp -R "$MOUNT_DIR/Supergence.app" /Applications/
    
    hdiutil detach "$MOUNT_DIR" -quiet
    rm -f "$TMP_DMG"
    rmdir "$MOUNT_DIR" || true

    # Create CLI symlink in ~/.local/bin/supergence
    cat << 'EOF' > "$BIN_DIR/supergence"
#!/usr/bin/env bash
open /Applications/Supergence.app
EOF
    chmod +x "$BIN_DIR/supergence"
    
    echo -e "\n  ${GREEN}✔ Supergence installed successfully in /Applications!${RESET}"
    echo -e "  ${GREEN}✔ Created 'supergence' CLI in ${BIN_DIR}${RESET}"
    echo -e "  Launching Supergence..."
    open /Applications/Supergence.app
    exit 0
  fi
elif [ "$OS" = "Linux" ]; then
  APPIMAGE_NAME="Supergence-${VERSION}.AppImage"
  TARGET_BIN="$BIN_DIR/supergence"
  
  URLS=(
    "${LOCAL_HOST}/downloader/${APPIMAGE_NAME}"
    "${LOCAL_HOST}/release/${APPIMAGE_NAME}"
    "${REMOTE_HOST}/${APPIMAGE_NAME}"
    "${FALLBACK_HOST}/${APPIMAGE_NAME}"
  )
  
  DOWNLOAD_OK=false
  for URL in "${URLS[@]}"; do
    echo -e "  Attempting package download from: ${GRAY}${URL}${RESET}..."
    if curl -fL --max-time 15 --progress-bar -o "$TARGET_BIN" "$URL"; then
      if [ -f "$TARGET_BIN" ] && [ $(wc -c <"$TARGET_BIN") -gt 1000000 ]; then
        DOWNLOAD_OK=true
        break
      fi
    fi
  done
  
  if [ "$DOWNLOAD_OK" = true ]; then
    chmod +x "$TARGET_BIN"
    echo -e "\n  ${GREEN}✔ Supergence CLI installed to ${TARGET_BIN}!${RESET}"
    echo -e "  Launching Supergence..."
    "$TARGET_BIN" &
    exit 0
  fi
fi

echo -e "\n  Download manually from: ${BOLD}https://silisleek.com/installer${RESET}\n"
