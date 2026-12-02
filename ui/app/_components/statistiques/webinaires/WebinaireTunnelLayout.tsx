"use client";

import { Button } from "@codegouvfr/react-dsfr/Button";
import type { ReactNode } from "react";

import styles from "./WebinaireTunnel.module.css";

interface WebinaireTunnelLayoutProps {
  etape: 1 | 2 | 3;
  titre: string;
  etapeSuivante?: string;
  onAnnuler: () => void;
  pied: ReactNode;
  /** Contenu plus large que la colonne des étapes (un tableau), placé entre le contenu et le pied. */
  elargi?: ReactNode;
  children: ReactNode;
}

/** Page du tunnel d'organisation d'un webinaire : colonne « Annuler et quitter », indicateur d'étapes, contenu. */
export function WebinaireTunnelLayout({
  etape,
  titre,
  etapeSuivante,
  onAnnuler,
  pied,
  elargi,
  children,
}: WebinaireTunnelLayoutProps) {
  return (
    <div className={styles.page}>
      <div className={styles.layout}>
        <aside className={styles.sidebar}>
          <Button
            priority="tertiary no outline"
            iconId="fr-icon-close-line"
            onClick={onAnnuler}
            className={styles.annuler}
          >
            Annuler et quitter
          </Button>
        </aside>

        <main id="contenu" tabIndex={-1} className={styles.contenu}>
          <div className={styles.colonne}>
            <p className={styles.fil}>Organiser un nouveau webinaire</p>

            <div className={styles.indicateur}>
              <div className={styles.etape}>
                <p className={styles.compteur}>Étape {etape} sur 3</p>
                <h1 className={styles.titre}>{titre}</h1>
              </div>
              <div
                className={styles.progression}
                role="progressbar"
                aria-label="Progression"
                aria-valuenow={etape}
                aria-valuemin={1}
                aria-valuemax={3}
              >
                {[1, 2, 3].map((segment) => (
                  <span key={segment} className={`${styles.segment} ${segment <= etape ? styles.segmentActif : ""}`} />
                ))}
              </div>
              {etapeSuivante && (
                <p className={styles.suivante}>
                  <strong>Étape suivante :</strong> {etapeSuivante}
                </p>
              )}
            </div>

            {children}
          </div>

          {elargi && <div className={styles.elargi}>{elargi}</div>}

          <div className={styles.colonne}>
            <div className={styles.pied}>{pied}</div>
          </div>
        </main>
      </div>
    </div>
  );
}
