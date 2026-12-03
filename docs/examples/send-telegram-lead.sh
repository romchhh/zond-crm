#!/usr/bin/env bash
# Send a test Telegram lead to ZOND CRM Intake API.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
if [[ -f "$ROOT/zond-crm-private/.env.intake" ]]; then
  set -a
  # shellcheck source=/dev/null
  source "$ROOT/zond-crm-private/.env.intake"
  set +a
fi
URL="${CRM_INTAKE_URL:-https://crm.zond.agency/api/intake}"
KEY="${ZOND_KEY_TELEGRAM:-${ZOND_INGEST_KEY:-}}"
[[ -n "$KEY" ]] || { echo "Missing ZOND_KEY_TELEGRAM" >&2; exit 1; }
EVENT="tg-test-$(date +%s)"
curl -sS -w "\nHTTP %{http_code}\n" -X POST "$URL" \
  -H "Authorization: Bearer $KEY" \
  -H "Content-Type: application/json" \
  -d "$(cat <<EOF
{
  "source": "Telegram",
  "event_id": "$EVENT",
  "thread_id": "bot/999001",
  "client": "Telegram Test User",
  "contact": "@test_user",
  "name": "Запрос в Telegram",
  "body": "Привіт! Хочу прорахунок.",
  "at": "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
}
EOF
)"
