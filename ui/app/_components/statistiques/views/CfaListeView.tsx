"use client";

import { Button } from "@codegouvfr/react-dsfr/Button";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import type { CfaListe } from "shared/models/data/nationalStats.model";

import { useAuth } from "@/app/_context/UserContext";
import { peutOrganiserWebinaire } from "@/app/suivi-des-indicateurs/access";

import { cfaListeDefinition } from "../cfaListes";
import { buildStatsFiltersQuery } from "../hooks/useStatsFilters";
import { CfaEtablissementsCard } from "../sections/CfaEtablissementsCard";
import { OverviewSection } from "../sections/OverviewSection";
import { CfaListeIcone } from "../ui/CfaListeIcone";
import { ouvrirTunnelWebinaire } from "../webinaires/depart";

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
  const router = useRouter();
  const { user } = useAuth();
  // Les CFA « à compléter » n'ont pas de contact admin : il n'y a personne à inviter.
  const peutOrganiser = peutOrganiserWebinaire(user ?? null) && liste !== "a_completer";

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
          {peutOrganiser && (
            <Button
              className={styles.organiser}
              iconId="ri-calendar-event-line"
              iconPosition="right"
              onClick={() => ouvrirTunnelWebinaire(router, { ids: [], liste, query })}
            >
              Organiser un nouveau webinaire
            </Button>
          )}
        </div>
        <p className={styles.description}>{descriptionPage}</p>
      </header>
      <OverviewSection>
        <CfaEtablissementsCard liste={liste} />
      </OverviewSection>
    </>
  );
}
