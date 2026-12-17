import type { IEffectifDetail } from "../types";
import type { DureeBadgeProps } from "../utils";

import { EffectifCoordonnees } from "./EffectifCoordonnees";
import sharedStyles from "./EffectifDetail.module.css";
import { EffectifFormationInfo } from "./EffectifFormationInfo";
import { EffectifPersonalInfo } from "./EffectifPersonalInfo";

interface EffectifFicheResumeProps {
  effectif: IEffectifDetail;
  badgeStyle: DureeBadgeProps;
  secteurs: Array<{ code: string; libelle: string }>;
}

export function EffectifFicheResume({ effectif, badgeStyle, secteurs }: EffectifFicheResumeProps) {
  return (
    <div className={sharedStyles.leftColumn}>
      <div className={sharedStyles.headerSection}>
        <h1 className={sharedStyles.mainTitle}>
          {effectif.nom} {effectif.prenom}
        </h1>
        <div className={sharedStyles.statusBadgeContainer}>
          <span className={sharedStyles.statusBadge}>INSCRIT SANS CONTRAT DEPUIS {badgeStyle.label}</span>
        </div>
      </div>

      <div className={sharedStyles.infoSection}>
        <EffectifPersonalInfo
          dateNaissance={effectif.date_de_naissance}
          adresse={effectif.adresse}
          rqth={effectif.rqth}
          infoParaClassName={sharedStyles.infoPara}
        />
        <EffectifCoordonnees
          telephone={effectif.telephone}
          courriel={effectif.courriel}
          rqth={effectif.rqth}
          referentHandicap={effectif.referent_handicap}
          coordTitleClassName={sharedStyles.coordTitle}
          infoParaClassName={sharedStyles.infoPara}
        />
      </div>

      <div className={sharedStyles.formationSection}>
        <EffectifFormationInfo
          dateDebut={effectif.date_inscription}
          badgeStyle={badgeStyle}
          organisme={effectif.organisme}
          formation={effectif.formation}
          secteurs={secteurs}
        />
      </div>
    </div>
  );
}
