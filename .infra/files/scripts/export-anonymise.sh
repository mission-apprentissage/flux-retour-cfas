#!/usr/bin/env bash

set -euo pipefail

{% if env_type != 'production' %}
echo "Export anonymisé réservé à la production" >&2
exit 1
{% endif %}

readonly container="tdb-export-anonymise"

function cleanup() {
  docker rm -f "$container" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker rm -f "$container" >/dev/null 2>&1 || true

timeout --kill-after=1m 330m docker run --rm --log-driver=none --name "$container" \
  --env-file /opt/app/.env_server \
  -e MNA_TDB_LOG_STDERR=true \
  ghcr.io/mission-apprentissage/mna_tdb_server:{{ app_version }} \
  node dist/index.js preprod:export-anonymise
