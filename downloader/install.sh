#!/usr/bin/env bash
# ==============================================================================
# SUPERGENCE — Autonomous AI Operating Environment (v1.0.0)
# Sovereign Desktop & CLI Installer (macOS, Linux, WSL)
#
# Usage:
#   curl -fsSL https://silisleek.com/supergence/install.sh | bash
# ==============================================================================

set -eo pipefail

BOLD="\033[1m"
GREEN="\033[32m"
YELLOW="\033[33m"
CYAN="\033[36m"
GRAY="\033[90m"
RED="\033[31m"
RESET="\033[0m"

echo -e "\n${BOLD}=======================================================${RESET}"
echo -e "${BOLD}  S U P E R G E N C E${RESET}"
echo -e "${GRAY}  Autonomous AI Operating Environment (v1.0.0)${RESET}"
echo -e "${BOLD}=======================================================${RESET}\n"

OS="$(uname -s)"
ARCH="$(uname -m)"
VERSION="1.0.0"
REMOTE_ORIGIN="https://silisleek.com/supergence"
LOCAL_ORIGIN="${SUPERGENCE_HOST:-http://127.0.0.1:3009}"

case "$ARCH" in
  x86_64|amd64) ARCH_NORMAL="x64" ;;
  arm64|aarch64) ARCH_NORMAL="arm64" ;;
  *)
    ARCH_NORMAL="$ARCH"
    ;;
esac

echo -e "  Platform detected: ${BOLD}$OS ($ARCH_NORMAL)${RESET}"

INSTALL_DIR="$HOME/.supergence"
BIN_DIR="$HOME/.local/bin"
mkdir -p "$INSTALL_DIR" "$BIN_DIR"

# Resilient curl wrapper: tries IPv4 first to prevent WSL/Docker IPv6 DNS hangs
curl_fetch() {
  local output_file="$1"
  local target_url="$2"
  curl -4 -fL --retry 3 --progress-bar -o "$output_file" "$target_url" 2>/dev/null || \
  curl -fL --retry 3 --progress-bar -o "$output_file" "$target_url"
}

# Clean HTTP probe that never leaks 404 to stderr
check_endpoint() {
  local target_url="$1"
  local code
  code=$(curl -4 -s -I -o /dev/null -w "%{http_code}" "$target_url" 2>/dev/null || curl -s -I -o /dev/null -w "%{http_code}" "$target_url" 2>/dev/null || echo "000")
  [ "$code" = "200" ]
}

DOWNLOAD_OK=false

# Handle macOS DMG if available
if [ "$OS" = "Darwin" ]; then
  DMG_NAME="Supergence-${VERSION}-${ARCH_NORMAL}.dmg"
  DMG_URLS=(
    "${REMOTE_ORIGIN}/${DMG_NAME}"
    "${LOCAL_ORIGIN}/downloader/${DMG_NAME}"
  )

  for url in "${DMG_URLS[@]}"; do
    if check_endpoint "$url"; then
      echo -e "  Downloading macOS disk image from: ${GRAY}${url}${RESET}..."
      TMP_DMG="/tmp/${DMG_NAME}"
      rm -f "$TMP_DMG"
      if curl_fetch "$TMP_DMG" "$url"; then
        if [ -s "$TMP_DMG" ] && [ $(wc -c <"$TMP_DMG") -gt 1000000 ]; then
          echo -e "  Mounting disk image..."
          MOUNT_DIR=$(mktemp -d -t supergence-mnt)
          hdiutil attach "$TMP_DMG" -mountpoint "$MOUNT_DIR" -nobrowse -quiet
          echo -e "  Installing to /Applications/Supergence.app..."
          rm -rf /Applications/Supergence.app
          cp -R "$MOUNT_DIR/Supergence.app" /Applications/
          hdiutil detach "$MOUNT_DIR" -quiet
          rm -f "$TMP_DMG"
          rmdir "$MOUNT_DIR" 2>/dev/null || true

          cat << 'EOF' > "$BIN_DIR/supergence"
#!/usr/bin/env bash
open /Applications/Supergence.app
EOF
          chmod +x "$BIN_DIR/supergence"
          DOWNLOAD_OK=true
          break
        fi
      fi
    fi
  done
fi

# Fallback or primary Linux / Portable installer
if [ "$DOWNLOAD_OK" = false ]; then
  TARBALL_NAME="supergence-linux-x64.tar.gz"
  TARBALL_URLS=(
    "${REMOTE_ORIGIN}/${TARBALL_NAME}"
    "${REMOTE_ORIGIN}/supergence-portable.tar.gz"
    "${LOCAL_ORIGIN}/downloader/${TARBALL_NAME}"
    "${LOCAL_ORIGIN}/downloader/supergence-portable.tar.gz"
  )

  TMP_TAR="/tmp/supergence-${VERSION}.tar.gz"
  for url in "${TARBALL_URLS[@]}"; do
    if check_endpoint "$url"; then
      echo -e "  Downloading Supergence engine from: ${GRAY}${url}${RESET}..."
      rm -f "$TMP_TAR"
      if curl_fetch "$TMP_TAR" "$url"; then
        if [ -s "$TMP_TAR" ]; then
          echo -e "  Verifying archive integrity..."
          if tar -tzf "$TMP_TAR" >/dev/null 2>&1 || tar -tf "$TMP_TAR" >/dev/null 2>&1; then
            echo -e "  Extracting runtime packages into ${INSTALL_DIR}..."
            (tar -xzf "$TMP_TAR" -C "$INSTALL_DIR" 2>/dev/null || tar -xf "$TMP_TAR" -C "$INSTALL_DIR")
            rm -f "$TMP_TAR"
            DOWNLOAD_OK=true
            break
          else
            echo -e "  ${YELLOW}Download was incomplete or corrupted, retrying...${RESET}"
            rm -f "$TMP_TAR"
          fi
        fi
      fi
    fi
  done
fi

if [ "$DOWNLOAD_OK" = true ]; then
  # Create CLI launcher
  cat << 'EOF' > "$BIN_DIR/supergence"
#!/usr/bin/env bash
SUPERGENCE_HOME="${SUPERGENCE_HOME:-$HOME/.supergence}"
NODE_BIN="node"

if ! command -v node >/dev/null 2>&1; then
  if [ -x "$SUPERGENCE_HOME/runtime/node" ]; then
    NODE_BIN="$SUPERGENCE_HOME/runtime/node"
  else
    echo "Error: Node.js runtime not found."
    echo "Please install Node.js (>= 20) or visit https://silisleek.com/supergence"
    exit 1
  fi
fi

exec "$NODE_BIN" "$SUPERGENCE_HOME/bin/supergence.mjs" "$@"
EOF
  chmod +x "$BIN_DIR/supergence"

  # Add to PATH in shell rc files if missing
  CURRENT_PATH="${PATH:-}"
  if [[ ":$CURRENT_PATH:" != *":$BIN_DIR:"* ]]; then
    export PATH="$BIN_DIR:$PATH"
    for rc in "$HOME/.bashrc" "$HOME/.zshrc" "$HOME/.profile"; do
      if [ -f "$rc" ]; then
        if ! grep -q 'export PATH="$HOME/.local/bin:$PATH"' "$rc" 2>/dev/null; then
          echo -e '\n# Supergence CLI PATH\nexport PATH="$HOME/.local/bin:$PATH"' >> "$rc"
        fi
      fi
    done
  fi

  echo -e "\n  ======================================================="
  echo -e "  ${GREEN}✔ Supergence installed successfully!${RESET}"
  echo -e "  Run ${BOLD}'supergence'${RESET} in any terminal window to launch."
  echo -e "  =======================================================\n"

  echo -e "  Starting Supergence in your terminal now (Press Ctrl+C to stop)..."
  exec "$BIN_DIR/supergence"
else
  echo -e "\n  ${RED}[!] Could not download Supergence package.${RESET}"
  echo -e "  Please verify your connection or download directly from:"
  echo -e "      ${BOLD}https://silisleek.com/supergence${RESET}\n"
  exit 1
fi
