#!/usr/bin/env bash
# Uptime probe for cron, a systemd timer or any external monitor.
# Usage: infra/monitoring/healthcheck.sh [base-url]
# Exit code 0 = healthy, 1 = at least one endpoint is not 200.
set -uo pipefail

BASE="${1:-http://localhost:8000}"
STATUS=0

for path in /healthz /readyz; do
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$BASE$path" 2>/dev/null)
  echo "$path -> ${code:-unreachable}"
  [ "$code" = "200" ] || STATUS=1
done

exit "$STATUS"
