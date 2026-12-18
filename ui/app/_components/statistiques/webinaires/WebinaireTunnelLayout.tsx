"use client";

import { Button } from "@codegouvfr/react-dsfr/Button";
import type { ReactNode } from "react";

import styles from "./WebinaireTunnel.module.css";

interface WebinaireTunnelLayoutProps {
  /** Absente de l'écran de vérification, qui suit les trois étapes sans en faire partie. */
  etape?: 1 | 2 | 3;
  titre: string;
  etapeSuivante?: string;
  onAnnuler: () => void;
  /** Retour à l'écran précédent ; sur le premier écran, il quitte le tunnel après confirmation. */
  onRetour: () => void;
  /** Message au-dessus des boutons (une erreur de validation). */
  alerte?: ReactNode;
  /** Action principale de l'écran, et ce qui s'y rattache (un lien sous le bouton). */
  pied?: ReactNode;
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
  onRetour,
  alerte,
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
                {etape && <p className={styles.compteur}>Étape {etape} sur 3</p>}
                <h1 className={styles.titre}>{titre}</h1>
              </div>
              {etape && (
                <div
                  className={styles.progression}
                  role="progressbar"
                  aria-label="Progression"
                  aria-valuenow={etape}
                  aria-valuemin={1}
                  aria-valuemax={3}
                >
                  {[1, 2, 3].map((segment) => (
                    <span
                      key={segment}
                      className={`${styles.segment} ${segment <= etape ? styles.segmentActif : ""}`}
                    />
                  ))}
                </div>
              )}
              {etape && etapeSuivante && (
                <p className={styles.suivante}>
                  <strong>Étape suivante :</strong> {etapeSuivante}
                </p>
              )}
            </div>

            {children}
          </div>

          {elargi && <div className={styles.elargi}>{elargi}</div>}

          <div className={styles.colonne}>
            <div className={styles.pied}>
              {alerte}
              <div className={styles.actions}>
                <Button priority="secondary" size="large" onClick={onRetour}>
                  Retour
                </Button>
                {pied && <div className={styles.principal}>{pied}</div>}
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
