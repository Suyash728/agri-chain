#!/usr/bin/env bash
# ==============================================================================
# AgriChain ESP32 Edge Node: flash sync + live telemetry dashboard (Linux & macOS)
# Usage: ./run_monitor.sh [--port /dev/ttyUSB0] [--skip-sync] [--clear] [--batch BAT-APL-903]
# The ESP32's serial port is detected automatically; pass --port to choose one.
# Windows: run_monitor.bat
# ==============================================================================

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR"

VENV_PYTHON="$PROJECT_DIR/.venv/bin/python"
MONITOR_SCRIPT="$PROJECT_DIR/hardware/monitor_live.py"

if [ ! -f "$VENV_PYTHON" ]; then
    echo "[!] Error: virtual environment python not found at $VENV_PYTHON"
    echo "    Create it: python3 -m venv .venv && .venv/bin/pip install -r hardware/requirements.txt"
    exit 1
fi

if ! "$VENV_PYTHON" -c "import serial, rich" >/dev/null 2>&1; then
    echo "[!] Error: the monitor needs pyserial and rich."
    echo "    Install them: .venv/bin/pip install -r hardware/requirements.txt"
    exit 1
fi

echo "========================================================"
echo "  🚚 AgriChain Edge Telemetry & LittleFS Sync Control"
echo "  ESP32 at 115200 baud (serial port auto-detected)"
echo "  Keys: [S] sync  [B] link batch  [P] pause  [Q] quit"
echo "========================================================"

exec "$VENV_PYTHON" "$MONITOR_SCRIPT" "$@"
