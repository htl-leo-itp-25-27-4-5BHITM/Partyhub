#!/usr/bin/env bash
# Writes the PartyHub manifests with their final images to a directory: render-k8s.sh <out> <backend-tag> <keycloak-tag>
# Applying them in one step avoids a first rollout with ":latest" and a second one with the real tag.
set -euo pipefail
out="$1" backend_tag="$2" keycloak_tag="$3"
for tag in "$backend_tag" "$keycloak_tag"; do
  [[ "$tag" =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$ ]] || { echo "Invalid image tag: $tag" >&2; exit 1; }
done
source="$(cd "$(dirname "$0")/../k8s" && pwd)"
mkdir -p "$out"
for file in postgres keycloak-db keycloak-theme-divider keycloak quarkus ingress; do
  cp "$source/$file.yaml" "$out/"
done
# Pods do not notice a changed ConfigMap that is mounted as single files; the checksum restarts them.
divider=$(git hash-object "$source/keycloak-theme-divider.yaml")
sed -e "s|/partyhub-keycloak:latest|/partyhub-keycloak:$keycloak_tag|" -e "s|THEME_DIVIDER_CHECKSUM|$divider|" \
  "$source/keycloak.yaml" > "$out/keycloak.yaml"
sed -e "s|/partyhub-backend:latest|/partyhub-backend:$backend_tag|" "$source/quarkus.yaml" > "$out/quarkus.yaml"
if grep -nE 'partyhub-(keycloak|backend):latest|THEME_DIVIDER_CHECKSUM' "$out"/*.yaml; then
  echo "Placeholder left in the manifests" >&2; exit 1
fi
