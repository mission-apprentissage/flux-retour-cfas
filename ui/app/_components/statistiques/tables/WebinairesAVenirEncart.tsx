"use client";

import { format } from "date-fns/format";
import { useId, useState } from "react";
import type { IWebinaireAVenir } from "shared/models/data/nationalStats.model";

import styles from "./WebinairesAVenirEncart.module.css";

/** Prévient les agents qu'un CFA est déjà invité à un webinaire à venir, pour ne pas l'inviter deux fois. */
export function WebinairesAVenirEncart({
  webinaires,
  ouvertParDefaut = false,
}: {
  webinaires: IWebinaireAVenir[];
  ouvertParDefaut?: boolean;
}) {
  const [ouvert, setOuvert] = useState(ouvertParDefaut);
  const detailId = useId();
  if (webinaires.length === 0) return null;

  return (
    <div className={styles.encart}>
      <button
        type="button"
        className={styles.titre}
        aria-expanded={ouvert}
        aria-controls={detailId}
        onClick={() => setOuvert((valeur) => !valeur)}
      >
        <span className={styles.texte}>
          <span className={`fr-icon-information-fill ${styles.icone}`} aria-hidden="true" />
          {webinaires.length === 1
            ? "Ce CFA est déjà invité sur un webinaire"
            : `Ce CFA est déjà invité sur ${webinaires.length} webinaires`}
        </span>
        <span
          className={`${ouvert ? "fr-icon-arrow-up-s-line" : "fr-icon-arrow-down-s-line"} ${styles.icone}`}
          aria-hidden="true"
        />
      </button>
      {ouvert && (
        <ul id={detailId} className={styles.liste}>
          {webinaires.map(({ id, date_debut, organisateur, organisation }) => (
            <li key={id} className={styles.ligne}>
              <span>
                Le{" "}
                <span className={`${styles.date} ${styles.souligne}`}>
                  {format(new Date(date_debut), "dd/MM/yyyy")}
                </span>
              </span>
              <span className={styles.organisation}>
                <span>
                  organisé par <span className={styles.souligne}>{organisateur}</span>
                </span>
                <span>{organisation}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
