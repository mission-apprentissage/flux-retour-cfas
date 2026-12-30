#!/usr/bin/env bash

set -euo pipefail

readonly SSH_OPTS=(-o BatchMode=yes -o ServerAliveInterval=60 -o ServerAliveCountMax=5)

function synchroniser() {
  local user
  user="${ANSIBLE_REMOTE_USER:?Utilisateur SSH attendu (ANSIBLE_REMOTE_USER)}"

  SECONDS=0
  ssh "${SSH_OPTS[@]}" "${user}@tdb.production.ssh.mna.internal" "sudo /opt/app/scripts/export-anonymise.sh" \
    | ssh "${SSH_OPTS[@]}" "${user}@tdb.preprod.ssh.mna.internal" "sudo /opt/app/scripts/import-anonymise.sh"
  echo "Durée : ${SECONDS} s"
}

if [[ -z "${CI:-}" ]]; then
  synchroniser
else
  synchroniser &> /tmp/deploy.log
fi
