"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import type { CfaListe } from "shared/models/data/nationalStats.model";

import { cfaListeDefinition } from "../cfaListes";
import { buildStatsFiltersQuery } from "../hooks/useStatsFilters";
import { CfaEtablissementsCard } from "../sections/CfaEtablissementsCard";
import { OverviewSection } from "../sections/OverviewSection";
import { CfaListeIcone } from "../ui/CfaListeIcone";

import styles from "./CfaListeView.module.css";

// Le script DSFR modifie le fil d'Ariane avant l'hydratation : on ne le rend que côté client.
const Breadcrumb = dynamic(
  () => import("@codegouvfr/react-dsfr/Breadcrumb").then((mod) => ({ default: mod.Breadcrumb })),
  {
    loading: () => <div className={styles.breadcrumbPlaceholder} />,
    ssr: false,
  }
);

/** Page d'une liste de déploiement : les CFA du territoire qui y figurent. Le territoire vient de l'URL. */
export function CfaListeView({ liste }: { liste: CfaListe }) {
  const { titre, descriptionPage } = cfaListeDefinition(liste);
  const query = buildStatsFiltersQuery(useSearchParams());

  return (
    <>
      <Breadcrumb
        className={styles.breadcrumb}
        currentPageLabel={`Déploiement • ${titre}`}
        segments={[{ label: "Suivi CFA", linkProps: { href: `/suivi-des-indicateurs/cfa${query}` } }]}
      />
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <CfaListeIcone liste={liste} grande />
          <h1 className={styles.title}>Liste des {titre}</h1>
        </div>
        <p className={styles.description}>{descriptionPage}</p>
      </header>
      <OverviewSection>
        <CfaEtablissementsCard liste={liste} />
      </OverviewSection>
    </>
  );
}
