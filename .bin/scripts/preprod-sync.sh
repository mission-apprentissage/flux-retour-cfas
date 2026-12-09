#!/usr/bin/env bash

set -euo pipefail

readonly SSH_OPTS=(-o BatchMode=yes -o ServerAliveInterval=60 -o ServerAliveCountMax=5)

function synchroniser() {
  local user sourceDb
  user="${ANSIBLE_REMOTE_USER:?Utilisateur SSH attendu (ANSIBLE_REMOTE_USER)}"
  sourceDb=$(sops -d --extract '["MNA_TDB_MONGODB_DB_NAME"]' "${ROOT_DIR}/.infra/env.production.yml")
  if [[ ! "$sourceDb" =~ ^[A-Za-z0-9_-]+$ ]]; then
    echo "Nom de la base de prod invalide" >&2
    return 1
  fi

  SECONDS=0
  ssh "${SSH_OPTS[@]}" "${user}@tdb.production.ssh.mna.internal" "sudo /opt/app/scripts/mongodb-dump.sh" \
    | ssh "${SSH_OPTS[@]}" "${user}@tdb.preprod.ssh.mna.internal" "sudo /opt/app/scripts/mongodb-restore.sh ${sourceDb}"
  echo "Durée : ${SECONDS} s"
}

if [[ -z "${CI:-}" ]]; then
  synchroniser
else
  synchroniser &> /tmp/deploy.log
fi
