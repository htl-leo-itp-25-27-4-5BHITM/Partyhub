#!/usr/bin/env bash
# Prints the Keycloak image tag for a commit (default HEAD). The tag depends only on the files that go into the image
# (Dockerfile.keycloak), so it stays the same while Keycloak does not change and a deployment does not restart it.
set -euo pipefail
commit="${1:-HEAD}"
inputs=$(git ls-tree "$commit" -- Dockerfile.keycloak keycloak/providers keycloak/themes keycloak/realm-staging.json)
[ "$(printf '%s\n' "$inputs" | wc -l)" -eq 4 ] || { echo "Keycloak image files missing in $commit" >&2; exit 1; }
echo "kc-$(printf '%s\n' "$inputs" | git hash-object --stdin | cut -c1-12)"
