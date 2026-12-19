#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
exec python -B -X utf8 v41verify/rollback.py "$@"
