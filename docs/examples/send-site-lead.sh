#!/usr/bin/env bash
# Send a test website lead to ZOND CRM Intake API.
# Usage:
#   ./docs/examples/send-site-lead.sh
#   CRM_INTAKE_URL=https://crm.zond.agency/api/intake ./docs/examples/send-site-lead.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
# shellcheck disable=SC1091
if [[ -f "$ROOT/zond-crm-private/.env.intake" ]]; then
  set -a
  # shellcheck source=/dev/null
  source "$ROOT/zond-crm-private/.env.intake"
  set +a
fi
URL="${CRM_INTAKE_URL:-https://crm.zond.agency/api/intake}"
KEY="${ZOND_KEY_SITE:-${ZOND_INGEST_KEY:-}}"
if [[ -z "$KEY" ]]; then
  echo "Set ZOND_KEY_SITE or ZOND_INGEST_KEY (see zond-crm-private/.env.intake)" >&2
  exit 1
fi
EVENT="web-test-$(date +%s)"
echo "POST $URL  event_id=$EVENT"
curl -sS -w "\nHTTP %{http_code}\n" -X POST "$URL" \
  -H "Authorization: Bearer $KEY" \
  -H "Content-Type: application/json" \
  -d "$(cat <<EOF
{
  "source": "Сайт",
  "event_id": "$EVENT",
  "thread_id": "test:site:$EVENT",
  "client": "Test Company",
  "contact": "+380501112233",
  "name": "Тестова заявка з сайту",
  "body": "Перевірка Intake API $(date -u +%Y-%m-%dT%H:%M:%SZ)"
}
EOF
)"
