#!/usr/bin/env bash
# Apply rendered manifests, safely replacing the legacy Keycloak database workload.
set -euo pipefail
manifests="${1:?Usage: apply-k8s.sh <rendered-directory>}"
test -f "$manifests/keycloak-db.yaml"
# Catch invalid manifests/permissions before stopping the existing database.
kubectl apply --dry-run=server -f "$manifests" > /dev/null
# A Deployment rename otherwise leaves both PostgreSQL servers using the same PVC.
# Foreground deletion waits for old pods to terminate; Service and PVC are retained.
kubectl delete deployment keycloak-db --ignore-not-found --cascade=foreground --wait=true --timeout=180s
kubectl apply -f "$manifests"
