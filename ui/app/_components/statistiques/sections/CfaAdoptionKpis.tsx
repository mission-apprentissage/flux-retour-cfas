"use client";

import { KpiFunnel, kpiFunnelCardClassName } from "../cards/KpiFunnel";
import { StatCard } from "../cards/StatCard";
import { CfaFunnelChart } from "../charts/CfaFunnelChart";
import { CFA_AVEC_COMPTE_DEFINITION, CFA_COMPATIBLES_DEFINITION, CFA_ESTIMATION_DEFINITION } from "../constants";
import { isLoadingVariation } from "../hooks/useLoadingVariation";
import { useStatsFilters } from "../hooks/useStatsFilters";
import { useCfaAdoptionStats } from "../hooks/useStatsQueries";
import { StatsErrorHandler } from "../ui/StatsErrorHandler";
import { formatVariationCfa } from "../utils";

const VARIATION_TITLE = "Évolution du nombre de CFA sur les 30 derniers jours";

export function CfaAdoptionKpis() {
  const { scope, regionLabel, departement, departementOptions } = useStatsFilters();
  const { data, isLoading, isFetching, error } = useCfaAdoptionStats(scope);
  const territoire = departementOptions.find((option) => option.value === departement)?.label ?? regionLabel;
  const loadingVariation = isLoadingVariation(isFetching, isLoading);

  return (
    <KpiFunnel
      title="État actuel de l'adoption du TBA par les CFA"
      subtitle={`Territoire : ${territoire}`}
      chart={
        <CfaFunnelChart
          valeurs={[data?.estimation, data?.eligibles, data?.avec_compte.current, data?.avec_collaboration.current]}
        />
      }
    >
      <StatsErrorHandler data={data} error={error} isLoading={isLoading}>
        <StatCard
          label="Estimation du nombre de CFA sur le territoire"
          value={data?.estimation}
          loading={isLoading}
          className={kpiFunnelCardClassName}
          reserveVariationSpace
          tooltip={CFA_ESTIMATION_DEFINITION}
        />
        <StatCard
          label="Total CFA éligibles collaboration ML"
          value={data?.eligibles}
          loading={isLoading}
          className={kpiFunnelCardClassName}
          reserveVariationSpace
          tooltip={CFA_COMPATIBLES_DEFINITION}
        />
        <StatCard
          label="CFA ayant un compte Tableau de bord"
          value={data?.avec_compte.current}
          variation={data && formatVariationCfa(data.avec_compte.variation)}
          variationTitle={VARIATION_TITLE}
          loading={isLoading}
          loadingPercentage={loadingVariation}
          className={kpiFunnelCardClassName}
          reserveVariationSpace
          tooltip={CFA_AVEC_COMPTE_DEFINITION}
        />
        <StatCard
          label="Total CFA ayant déjà collaboré"
          value={data?.avec_collaboration.current}
          variation={data && formatVariationCfa(data.avec_collaboration.variation)}
          variationTitle={VARIATION_TITLE}
          loading={isLoading}
          loadingPercentage={loadingVariation}
          className={kpiFunnelCardClassName}
          reserveVariationSpace
        />
      </StatsErrorHandler>
    </KpiFunnel>
  );
}
