#!/usr/bin/env bash

set -euo pipefail

{% if env_type != 'preprod' %}
echo "Restauration refusée hors preprod" >&2
exit 1
{% endif %}

readonly sourceDb="${1:?Base source attendue}"
readonly targetUri='{{ MNA_TDB_MONGODB_URI }}'
authority="${targetUri#*://}"
authority="${authority%%/*}"
if [[ "${authority##*@}" != *preprod* ]]; then
  echo "Restauration refusée : la base cible n'est pas une base de preprod" >&2
  exit 1
fi

readonly container="tdb-sync-preprod-restore"
config=$(mktemp)
readonly config
log=$(mktemp)
readonly log

function cleanup() {
  docker rm -f "$container" >/dev/null 2>&1 || true
  rm -f "$config" "$log"
}
trap cleanup EXIT

docker rm -f "$container" >/dev/null 2>&1 || true

cat > "$config" <<'YAML'
uri: '{{ MNA_TDB_MONGODB_URI }}{{ MNA_TDB_MONGODB_DB_NAME }}?{{ MNA_TDB_MONGODB_OPTIONS }}'
YAML

timeout --kill-after=1m 330m docker run -i --rm --log-driver=none --name "$container" \
  -v "$config:/run/sync/mongo.yaml:ro" \
  --entrypoint mongorestore mongo:8 \
  --config=/run/sync/mongo.yaml \
  --archive --gzip \
  --nsInclude="${sourceDb}.*" \
  --nsFrom="${sourceDb}.*" \
  --nsTo="{{ MNA_TDB_MONGODB_DB_NAME }}.*" \
  --drop \
  --bypassDocumentValidation 2>&1 | tee "$log"

restored=$(grep -oE '[0-9]+ document\(s\) restored successfully' "$log" | grep -oE '^[0-9]+' || echo 0)
failed=$(grep -oE '[0-9]+ document\(s\) failed to restore' "$log" | grep -oE '^[0-9]+' || echo 0)
if (( restored == 0 || failed > 0 )); then
  echo "Restauration incomplète : ${restored} document(s) restauré(s), ${failed} en échec" >&2
  exit 1
fi
