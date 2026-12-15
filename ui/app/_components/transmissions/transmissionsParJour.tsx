import { fr } from "@codegouvfr/react-dsfr";
import { Button } from "@codegouvfr/react-dsfr/Button";
import { ReactNode } from "react";

import { formatDate } from "@/app/_utils/date.utils";

import styles from "./transmissions.module.scss";

export interface TransmissionDay {
  day: string;
  success: number;
  error: number;
  pending?: number;
  non_conserves?: number;
  total: number;
}

export interface TransmissionsByDayResponse {
  data: TransmissionDay[];
  pagination: { total: number; page: number; limit: number; lastPage: number };
}

export const TRANSMISSIONS_COLUMNS = [
  { label: "Date de transmission", dataKey: "day", sortable: false },
  { label: "Transmission", dataKey: "status", sortable: false },
  { label: "Effectifs transmis", dataKey: "success", sortable: false },
  { label: "Effectifs en échec", dataKey: "error", sortable: false },
  { label: "Effectifs non conservés", dataKey: "non_conserves", sortable: false },
  { label: "Total effectifs", dataKey: "total", sortable: false },
  { label: "", dataKey: "actions", sortable: false },
];

export function ligneTransmissionParJour(
  transmission: TransmissionDay,
  lienRapport: string,
  formaterNombre: (nombre: number) => ReactNode = (nombre) => nombre
) {
  const formattedDay = formatDate(transmission.day);
  const hasError = Number(transmission.error) > 0;

  return {
    _id: transmission.day,
    rawData: transmission,
    element: {
      day: formattedDay,
      status: hasError ? (
        <span className={`${styles.status} ${styles.statusIncomplete}`}>
          <i className={fr.cx("fr-icon-close-circle-fill", "fr-icon--sm")} aria-hidden="true" />
          Incomplète
        </span>
      ) : Number(transmission.pending) > 0 ? (
        <span className={`${styles.status} ${styles.statusPending}`}>
          <i className={fr.cx("fr-icon-time-fill", "fr-icon--sm")} aria-hidden="true" />
          En cours de traitement
        </span>
      ) : (
        <span className={`${styles.status} ${styles.statusComplete}`}>
          <i className={fr.cx("fr-icon-checkbox-circle-fill", "fr-icon--sm")} aria-hidden="true" />
          Complète
        </span>
      ),
      success: formaterNombre(transmission.success),
      error: <span className={hasError ? styles.errorCount : undefined}>{formaterNombre(transmission.error)}</span>,
      non_conserves: formaterNombre(transmission.non_conserves ?? 0),
      total: formaterNombre(transmission.total),
      actions: (
        <Button
          linkProps={{ href: lienRapport }}
          priority="tertiary no outline"
          size="small"
          iconId="fr-icon-arrow-right-line"
          iconPosition="right"
          title={`Voir le rapport du ${formattedDay}`}
        >
          Voir le rapport
        </Button>
      ),
    },
  };
}
