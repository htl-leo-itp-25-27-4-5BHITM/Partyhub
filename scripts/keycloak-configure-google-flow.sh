#!/usr/bin/env bash
# Prepare the first-login flow before enabling the Google provider. See docs/google-sign-in.md.
set -euo pipefail
set +x

case "${1:-}" in
  --local)
    exec_kc() { docker compose exec -T keycloak "$@"; }
    ;;
  --cluster)
    KUBECTL=(kubectl)
    if [[ -n "${KUBE_NAMESPACE:-}" ]]; then
      KUBECTL+=(-n "$KUBE_NAMESPACE")
    fi
    exec_kc() { "${KUBECTL[@]}" exec -i deploy/keycloak -c keycloak -- "$@"; }
    ;;
  *)
    echo "Usage: $0 --local|--cluster [--enable CLIENT_ID_FILE CLIENT_SECRET_FILE]" >&2
    exit 2
    ;;
esac

if [[ $# != 1 ]]; then
  if [[ $# != 4 || "$2" != --enable ]]; then
    echo "Usage: $0 --local|--cluster [--enable CLIENT_ID_FILE CLIENT_SECRET_FILE]" >&2
    exit 2
  fi
  client_id_file=$3
  client_secret_file=$4
fi

flow=partyhub-google-link
parent="authentication/flows/$flow"
config_dir=$(exec_kc mktemp -d)
trap 'exec_kc rm -f -- "$config_dir/kcadm"; exec_kc rmdir -- "$config_dir"' EXIT

exec_kc bash -c '
  /opt/keycloak/bin/kcadm.sh config credentials --config "$1" \
    --server "http://localhost:8080${KC_HTTP_RELATIVE_PATH:-}" --realm master \
    --user "$KC_BOOTSTRAP_ADMIN_USERNAME" --password "$KC_BOOTSTRAP_ADMIN_PASSWORD" >/dev/null
' _ "$config_dir/kcadm"

kcadm() { exec_kc /opt/keycloak/bin/kcadm.sh "$@" -r partyhub --config "$config_dir/kcadm"; }

flow_id() {
  kcadm get authentication/flows --fields id,alias |
    python3 -c 'import json,sys; print(next((f["id"] for f in json.load(sys.stdin) if f["alias"] == sys.argv[1]), ""))' "$flow"
}

id=$(flow_id)
if [[ -z "$id" ]]; then
  kcadm create authentication/flows/first%20broker%20login/copy -s "newName=$flow"
  id=$(flow_id)
  [[ -n "$id" ]]
fi

executions=$(kcadm get "$parent/executions")
updates=$(python3 -c '
import json, sys

executions = json.load(sys.stdin)
requirements = {
    "idp-review-profile": "DISABLED",
    "idp-create-user-if-unique": "DISABLED",
    "idp-email-verification": "DISABLED",
    "idp-confirm-link": "REQUIRED",
    "idp-username-password-form": "REQUIRED",
}
for provider, requirement in requirements.items():
    matches = [item for item in executions if item.get("providerId") == provider]
    if len(matches) != 1:
        sys.exit(f"Unexpected Google link flow: expected one {provider} execution")
    item = matches[0]
    if item["requirement"] != requirement:
        item["requirement"] = requirement
        print(json.dumps(item))
' <<<"$executions")

while IFS= read -r update; do
  if [[ -n "$update" ]]; then
    kcadm update "$parent/executions" -f - <<<"$update"
  fi
done <<<"$updates"

# Detect a candidate before the built-in account linking subflow. Keep its conditional 2FA.
if ! python3 -c '
import json,sys
sys.exit(not any(item.get("providerId") == "idp-detect-existing-broker-user" and
                 item["requirement"] == "REQUIRED" and item["level"] == 0
                 for item in json.load(sys.stdin)))
' <<<"$executions"; then
  kcadm create authentication/executions -s "parentFlow=$id" \
    -s authenticator=idp-detect-existing-broker-user -s requirement=REQUIRED -s priority=15
fi

if [[ $# == 1 ]]; then
  echo "Flow $flow is ready."
  exit 0
fi

# POST installs the provider and its linking policy together. Read credentials from files
# and pipe the representation over stdin to keep it out of command arguments and logs.
if ! python3 -c '
import json, pathlib, sys
try:
    client_id, client_secret = [pathlib.Path(name).read_text().strip() for name in sys.argv[2:]]
except (OSError, UnicodeError):
    sys.exit("Unable to read the OAuth credential files.")
if not client_id or not client_secret:
    sys.exit("Both OAuth credential files must be nonempty.")
print(json.dumps({
    "alias": "google", "displayName": "Google", "providerId": "google",
    "firstBrokerLoginFlowAlias": sys.argv[1],
    "enabled": True, "trustEmail": False, "storeToken": False, "linkOnly": False,
    "config": {
        "clientId": client_id, "clientSecret": client_secret, "syncMode": "IMPORT",
        "defaultScope": "openid profile email", "offlineAccess": "false",
        "issuer": "https://accounts.google.com,accounts.google.com",
        "validateSignature": "true", "useJwksUrl": "true",
        "jwksUrl": "https://www.googleapis.com/oauth2/v3/certs",
    },
}))
' "$flow" "$client_id_file" "$client_secret_file" |
  kcadm create identity-provider/instances -f - >/dev/null 2>&1; then
  echo "Google provider setup failed. Check the OAuth credential files and whether alias google already exists." >&2
  exit 1
fi

echo "Google sign-in enabled for partyhub."
