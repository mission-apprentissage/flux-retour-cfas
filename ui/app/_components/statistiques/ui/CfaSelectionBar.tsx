"use client";

import { Checkbox } from "@codegouvfr/react-dsfr/Checkbox";

import styles from "./CfaSelectionBar.module.css";
import { InviterWebinaireMenu } from "./InviterWebinaireMenu";

interface CfaSelectionBarProps {
  nbSelectionnes: number;
  /** Les identifiants à sélectionner sont en cours de chargement. */
  enChargement: boolean;
  onToggleTout: () => void;
  /** Sans cette action, le menu « Inviter à un webinaire » n'est pas proposé : dans le tunnel, on y est déjà. */
  onOrganiser?: () => void;
  nbWebinairesAVenir?: number;
}

/** Barre au-dessus du tableau : tout sélectionner ou désélectionner, compteur et invitation à un webinaire. */
export function CfaSelectionBar({
  nbSelectionnes,
  enChargement,
  onToggleTout,
  onOrganiser,
  nbWebinairesAVenir,
}: CfaSelectionBarProps) {
  return (
    <div className={styles.barre}>
      <div className={styles.caseTout}>
        <Checkbox
          small
          options={[
            {
              label: (
                <span className="fr-sr-only">
                  {nbSelectionnes > 0
                    ? "Désélectionner tous les CFA"
                    : "Sélectionner tous les CFA éligibles qui correspondent aux filtres"}
                </span>
              ),
              nativeInputProps: { checked: nbSelectionnes > 0, disabled: enChargement, onChange: onToggleTout },
            },
          ]}
        />
      </div>
      <p className={styles.compteur} aria-live="polite">
        {nbSelectionnes === 0
          ? "Aucun CFA sélectionné"
          : `${nbSelectionnes.toLocaleString("fr-FR")} CFA sélectionné${nbSelectionnes > 1 ? "s" : ""}`}
      </p>
      {onOrganiser && (
        <InviterWebinaireMenu
          disabled={nbSelectionnes === 0}
          nbWebinairesAVenir={nbWebinairesAVenir}
          onOrganiser={onOrganiser}
        />
      )}
    </div>
  );
}
