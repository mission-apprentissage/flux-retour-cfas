"use client";

import type { CfaListe } from "shared/models/data/nationalStats.model";

import { CardSkeleton } from "@/app/_components/common/Skeleton";

import { OverviewCard } from "../cards/OverviewCard";
import { useStatsFilters } from "../hooks/useStatsFilters";
import { useCfaDeploiementStats } from "../hooks/useStatsQueries";
import { StatsErrorHandler } from "../ui/StatsErrorHandler";

import styles from "./CfaDeploiementSection.module.css";

const LISTES: ReadonlyArray<{
  liste: CfaListe;
  titre: string;
  description: string;
  icone: string;
  couleur: string;
}> = [
  {
    liste: "a_acquerir",
    titre: "CFA à acquérir",
    description: "CFA éligibles qui n'ont pas encore créé leur compte pour collaborer",
    icone: "fr-icon-send-plane-fill",
    couleur: styles.acquerir,
  },
  {
    liste: "a_mobiliser",
    titre: "CFA à mobiliser sur la collaboration",
    description: "CFA qui ont un compte mais n'ont pas collaboré",
    icone: "fr-icon-checkbox-circle-fill",
    couleur: styles.mobiliser,
  },
  {
    liste: "a_completer",
    titre: "CFA à compléter",
    description: "CFA qui pourraient être éligibles si un utilisateur « Admin » est identifié",
    icone: "fr-icon-pencil-fill",
    couleur: styles.completer,
  },
  {
    liste: "a_relancer",
    titre: "CFA à relancer",
    description: "CFA invités mais qui n'ont soit pas encore créé leur compte, soit pas encore collaboré",
    icone: "fr-icon-refresh-fill",
    couleur: styles.relancer,
  },
];

export function CfaDeploiementSection() {
  const { scope } = useStatsFilters();
  const { data, isLoading, error } = useCfaDeploiementStats(scope);

  return (
    <OverviewCard title="Déploiement restant">
      <StatsErrorHandler data={data} error={error} isLoading={isLoading}>
        <div className={styles.listes}>
          {LISTES.map(({ liste, titre, description, icone, couleur }) => (
            <div key={liste} className={styles.liste}>
              <span className={`${styles.icone} ${couleur} ${icone}`} aria-hidden="true" />
              <h4 className={styles.titre}>{titre}</h4>
              {isLoading ? (
                <CardSkeleton />
              ) : (
                <>
                  <div className={styles.valeur}>{(data?.[liste] ?? 0).toLocaleString("fr-FR")}</div>
                  <p className={styles.description}>{description}</p>
                </>
              )}
            </div>
          ))}
        </div>
      </StatsErrorHandler>
    </OverviewCard>
  );
}
