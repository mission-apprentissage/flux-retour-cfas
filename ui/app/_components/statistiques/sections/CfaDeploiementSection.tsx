"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { CardSkeleton } from "@/app/_components/common/Skeleton";

import { OverviewCard } from "../cards/OverviewCard";
import { CFA_LISTES_DEFINITIONS, cfaListeUrl } from "../cfaListes";
import { buildStatsFiltersQuery, useStatsFilters } from "../hooks/useStatsFilters";
import { useCfaDeploiementStats } from "../hooks/useStatsQueries";
import { CfaListeIcone } from "../ui/CfaListeIcone";
import { StatsErrorHandler } from "../ui/StatsErrorHandler";

import styles from "./CfaDeploiementSection.module.css";

export function CfaDeploiementSection() {
  const { scope } = useStatsFilters();
  const query = buildStatsFiltersQuery(useSearchParams());
  const { data, isLoading, error } = useCfaDeploiementStats(scope);

  return (
    <OverviewCard title="Déploiement restant">
      <StatsErrorHandler data={data} error={error} isLoading={isLoading}>
        <div className={styles.listes}>
          {CFA_LISTES_DEFINITIONS.map(({ liste, titre, description }) => (
            <div key={liste} className={styles.liste}>
              <CfaListeIcone liste={liste} />
              <h4 className={styles.titre}>{titre}</h4>
              {isLoading ? (
                <CardSkeleton />
              ) : (
                <>
                  <div className={styles.valeur}>{(data?.[liste] ?? 0).toLocaleString("fr-FR")}</div>
                  <p className={styles.description}>{description}</p>
                  <Link
                    href={cfaListeUrl(liste, query)}
                    className={`fr-link fr-link--sm fr-link--icon-right fr-icon-arrow-right-line ${styles.lien}`}
                  >
                    Voir la liste
                  </Link>
                </>
              )}
            </div>
          ))}
        </div>
      </StatsErrorHandler>
    </OverviewCard>
  );
}
