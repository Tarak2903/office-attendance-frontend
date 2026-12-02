#!/usr/bin/env bash
# Write the Angular runtime config (public/config.json) from the backend stack's outputs.
# Usage: scripts/write-config.sh [out-path]
source "$(dirname "$0")/lib.sh"
load_env PROJECT_NAME AWS_REGION OFFICE_TZ

STACK="$(app_stack_name)"
OUT="${1:-$REPO_ROOT/public/config.json}"
POOL="$(stack_output "$STACK" UserPoolId)"
CLIENT="$(stack_output "$STACK" UserPoolClientId)"
API="$(stack_output "$STACK" ApiUrl)"
[[ -n "$POOL" && "$POOL" != "None" && -n "$API" ]] || {
  echo "ERROR: no outputs on stack $STACK - deploy the backend repo first." >&2; exit 1; }

mkdir -p "$(dirname "$OUT")"
cat > "$OUT" <<JSON
{
  "region": "$AWS_REGION",
  "userPoolId": "$POOL",
  "userPoolClientId": "$CLIENT",
  "apiUrl": "$API",
  "appName": "${APP_DISPLAY_NAME:-Office Attendance}",
  "officeTz": "$OFFICE_TZ"
}
JSON
echo "Wrote $OUT"
