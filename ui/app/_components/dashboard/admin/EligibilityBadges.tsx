"use client";

import { Badge } from "@codegouvfr/react-dsfr/Badge";
import { ReactNode } from "react";

import { formatDate } from "@/app/_utils/date.utils";

import styles from "./encart-admin.module.scss";

export type EligibilityCheck = {
  passed: boolean;
  details?: {
    effectifsErpCount?: number;
    effectifsDecaCount?: number;
    decaActif?: boolean;
    comptesConfirmes?: number;
    natureActuelle?: string | null;
  };
};

export function EtatBadge({ active, suspendedAt }: { active: boolean; suspendedAt?: string | Date | null }) {
  if (active && suspendedAt) {
    return (
      <Badge severity="warning" small>
        Suspendue depuis le {formatDate(suspendedAt)}
      </Badge>
    );
  }
  return active ? (
    <Badge severity="success" small>
      Activé
    </Badge>
  ) : (
    <Badge noIcon small>
      Non activé
    </Badge>
  );
}

export function CheckLine({ passed, children }: { passed: boolean; children: ReactNode }) {
  const iconClassName = passed
    ? `fr-icon-checkbox-circle-fill fr-icon--sm ${styles.checkIconOk}`
    : `fr-icon-close-circle-fill fr-icon--sm ${styles.checkIconKo}`;

  return (
    <p className={styles.checkLine}>
      <i className={iconClassName} aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

type ChecksCommuns = Record<"exists_with_siret_uai" | "nature" | "not_closed" | "has_effectifs", EligibilityCheck>;

export function CheckLinesCommunes({ checks }: { checks: ChecksCommuns }) {
  return (
    <>
      <CheckLine passed={checks.exists_with_siret_uai.passed}>Présent en base avec SIRET et UAI</CheckLine>
      <CheckLine passed={checks.nature.passed}>
        Nature autre que «&nbsp;responsable&nbsp;», connue hors référentiel (actuelle&nbsp;:{" "}
        <strong>{checks.nature.details?.natureActuelle ?? "—"}</strong>)
      </CheckLine>
      <CheckLine passed={checks.not_closed.passed}>Établissement ouvert</CheckLine>
      <CheckLine passed={checks.has_effectifs.passed}>
        Effectifs sur années scolaires actives (ERP&nbsp;: {checks.has_effectifs.details?.effectifsErpCount ?? 0},
        DECA&nbsp;: {checks.has_effectifs.details?.effectifsDecaCount ?? 0})
      </CheckLine>
    </>
  );
}
