#!/usr/bin/env bash
# Convenience copy for running from inside hardware/; the real launcher is ../run_monitor.sh.
exec "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/../run_monitor.sh" "$@"
