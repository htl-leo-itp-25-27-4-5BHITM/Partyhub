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

config_dir=$(exec_kc mktemp -d)
trap 'exec_kc rm -f -- "$config_dir/kcadm"; exec_kc rmdir -- "$config_dir"' EXIT

exec_kc bash -c '
  /opt/keycloak/bin/kcadm.sh config credentials --config "$1" \
    --server "http://localhost:8080${KC_HTTP_RELATIVE_PATH:-}" --realm master \
    --user "$KC_BOOTSTRAP_ADMIN_USERNAME" --password "$KC_BOOTSTRAP_ADMIN_PASSWORD" >/dev/null
' _ "$config_dir/kcadm"

kcadm() { exec_kc /opt/keycloak/bin/kcadm.sh "$@" -r partyhub --config "$config_dir/kcadm"; }

ensure_flow() {
  local flow=$1 id
  id=$(kcadm get authentication/flows --fields id,alias |
    python3 -c 'import json,sys; print(next((f["id"] for f in json.load(sys.stdin) if f["alias"] == sys.argv[1]), ""))' "$flow")
  if [[ -z "$id" ]]; then
    id=$(kcadm create authentication/flows -i -s "alias=$flow" -s providerId=basic-flow -s topLevel=true -s builtIn=false)
  fi
  shift
  ensure_executions "$flow" "$id" "$@"
}

ensure_executions() {
  local flow=$1 id=$2 executions
  executions=$(kcadm get "authentication/flows/$flow/executions")
  local provider priority
  shift 2
  priority=10
  for provider in "$@"; do
    if ! python3 -c '
import json,sys
sys.exit(not any(e.get("providerId")==sys.argv[1] and e.get("requirement")=="REQUIRED"
                 for e in json.load(sys.stdin)))
' "$provider" <<<"$executions"; then
      kcadm create authentication/executions -s "parentFlow=$id" -s "authenticator=$provider" \
        -s requirement=REQUIRED -s "priority=$priority" >/dev/null
    fi
    priority=$((priority + 10))
  done
}

# Direct Account Console/API and UPDATE_PROFILE writes would bypass PartyHub's
# confirmation rules. Preserve all other user-profile validators and permissions.
kcadm get users/profile | python3 -c '
import json,sys
profile = json.load(sys.stdin)
email = next(a for a in profile["attributes"] if a["name"] == "email")
email.setdefault("validations", {})["partyhub-confirmed-email"] = {}
print(json.dumps(profile))
' | kcadm update users/profile -f - >/dev/null

ensure_flow partyhub-google-sign-in partyhub-google-account partyhub-google-confirm-password
ensure_flow partyhub-google-register partyhub-google-account idp-create-user-if-unique

# Existing users who enrolled in Keycloak OTP still complete that step after Google.
ensure_flow partyhub-google-otp partyhub-google-account
otp_parent=authentication/flows/partyhub-google-otp/executions
otp_alias=partyhub-google-conditional-otp
otp_execution() {
  kcadm get "$otp_parent" | python3 -c '
import json,sys
print(next((json.dumps(e) for e in json.load(sys.stdin) if e.get("displayName") == sys.argv[1]), ""))
' "$otp_alias"
}
if [[ -z "$(otp_execution)" ]]; then
  kcadm create "$otp_parent/flow" -s "alias=$otp_alias" -s type=basic-flow >/dev/null
fi
otp_id=$(otp_execution | python3 -c 'import json,sys; print(json.load(sys.stdin)["flowId"])')
ensure_executions "$otp_alias" "$otp_id" conditional-user-configured auth-otp-form
otp_execution | python3 -c '
import json,sys
execution=json.load(sys.stdin)
execution["requirement"]="CONDITIONAL"
print(json.dumps(execution))
' | kcadm update "$otp_parent" -f - >/dev/null

if [[ $# == 1 ]]; then
  echo "Google sign-in and registration flows are ready."
  exit 0
fi

configure_provider() {
  local alias=$1 flow=$2 trust_email=$3
  if kcadm get "identity-provider/instances/$alias" --fields alias >/dev/null 2>&1; then
    kcadm update "identity-provider/instances/$alias" -s "firstBrokerLoginFlowAlias=$flow" \
      -s "trustEmail=$trust_email" -s postBrokerLoginFlowAlias=partyhub-google-otp -s enabled=true >/dev/null
    return
  fi

  python3 -c '
import json, pathlib, sys
alias, flow, trust_email, id_file, secret_file = sys.argv[1:]
try:
    client_id, client_secret = [pathlib.Path(name).read_text().strip() for name in (id_file, secret_file)]
except (OSError, UnicodeError):
    sys.exit("Unable to read the OAuth credential files.")
if not client_id or not client_secret:
    sys.exit("Both OAuth credential files must be nonempty.")
print(json.dumps({
    "alias": alias, "displayName": "Google", "providerId": "google",
    "firstBrokerLoginFlowAlias": flow, "postBrokerLoginFlowAlias": "partyhub-google-otp", "enabled": True, "trustEmail": trust_email == "true",
    "storeToken": False, "linkOnly": False,
    "config": {
        "clientId": client_id, "clientSecret": client_secret, "syncMode": "IMPORT",
        "defaultScope": "openid profile email", "offlineAccess": "false",
        "issuer": "https://accounts.google.com,accounts.google.com",
        "validateSignature": "true", "useJwksUrl": "true",
        "jwksUrl": "https://www.googleapis.com/oauth2/v3/certs",
    },
}))
' "$alias" "$flow" "$trust_email" "$client_id_file" "$client_secret_file" |
    kcadm create identity-provider/instances -f - >/dev/null 2>&1
}

configure_provider google partyhub-google-sign-in false
configure_provider google-register partyhub-google-register false
echo "Google sign-in and registration enabled for partyhub."
