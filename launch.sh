#!/usr/bin/env bash
# Supergence Launcher for macOS and Linux
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo "======================================================="
echo "  S U P E R G E N C E"
echo "  Autonomous AI Operating Environment (v1.0.0)"
echo "======================================================="
echo ""

if [ "$(uname -s)" = "Darwin" ] && [ -d "/Applications/Supergence.app" ]; then
    echo "[OK] Opening Supergence Desktop Application..."
    open /Applications/Supergence.app
    exit 0
fi

if command -v node >/dev/null 2>&1; then
    echo "[OK] Launching Supergence Engine via Node.js..."
    node bin/supergence.mjs start
    exit 0
fi

echo "[!] Node.js runtime not detected."
echo "Please install Node.js from https://nodejs.org or visit http://localhost:3009/installer.html"
