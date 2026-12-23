#!/usr/bin/env bash
set -euo pipefail
#Needs to be run as sudo

case "${1:-}" in
  on)
    /opt/app/tools/maintenance/maintenance-on.sh
    docker service scale tdb_queue_processor=0 tdb_jobs_processor=0 tdb_server=0 tdb_ui=0 tdb_server-classifier=0 tdb_metabase=0
    ;;
  off)
    docker service scale tdb_server=2 tdb_ui=2
    /opt/app/tools/maintenance/maintenance-off.sh
    docker service scale tdb_server-classifier=1 tdb_queue_processor=1 tdb_jobs_processor=1 tdb_metabase=1
    ;;
  *)
    echo "Usage : fermeture.sh on|off" >&2
    exit 1
    ;;
esac
