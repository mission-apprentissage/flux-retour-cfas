#!/usr/bin/env bash

set -euo pipefail

{% if env_type != 'preprod' %}
echo "Import refusé hors preprod" >&2
exit 1
{% endif %}

readonly targetUri='{{ MNA_TDB_MONGODB_URI }}'
authority="${targetUri#*://}"
authority="${authority%%/*}"
if [[ "${authority##*@}" != *preprod* ]]; then
  echo "Import refusé : la base cible n'est pas une base de preprod" >&2
  exit 1
fi

readonly processors=(tdb_queue_processor tdb_jobs_processor)
declare -A replicas
for service in "${processors[@]}"; do
  replicas[$service]=$(docker service inspect --format '{% raw %}{{.Spec.Mode.Replicated.Replicas}}{% endraw %}' "$service")
done

function relancer_processors() {
  local service
  for service in "${processors[@]}"; do
    docker service scale --detach "${service}=${replicas[$service]}" >/dev/null
  done
}

docker service scale tdb_queue_processor=0 tdb_jobs_processor=0 >/dev/null

cd /opt/app
code=0
timeout --kill-after=1m 330m /opt/app/tools/docker-compose.sh run --rm --no-deps -T \
  -e MNA_TDB_LOG_STDERR=true \
  server node dist/index.js preprod:import-anonymise || code=$?

if (( code == 0 || code == 3 )); then
  relancer_processors
else
  echo "Import interrompu : processors laissés à 0 jusqu'à la prochaine synchro" >&2
fi
exit "$code"
