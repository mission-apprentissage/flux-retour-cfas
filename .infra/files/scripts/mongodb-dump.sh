#!/usr/bin/env bash

set -euo pipefail

readonly container="tdb-sync-preprod-dump"
config=$(mktemp)
readonly config

function cleanup() {
  docker rm -f "$container" >/dev/null 2>&1 || true
  rm -f "$config"
}
trap cleanup EXIT

docker rm -f "$container" >/dev/null 2>&1 || true

cat > "$config" <<'YAML'
uri: '{{ MNA_TDB_MONGODB_URI }}{{ MNA_TDB_MONGODB_DB_NAME }}?{{ MNA_TDB_MONGODB_OPTIONS }}'
YAML

timeout --kill-after=1m 330m docker run -i --rm --log-driver=none --name "$container" \
  -v "$config:/run/sync/mongo.yaml:ro" \
  --entrypoint mongodump mongo:8 \
  --config=/run/sync/mongo.yaml \
  --archive --gzip
