"use client";

import { Button } from "@codegouvfr/react-dsfr/Button";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";

import { useAuth } from "@/app/_context/UserContext";
import { isAdminUser } from "@/app/suivi-des-indicateurs/access";

import { useWebinaireModelesCompteurs } from "../hooks/useStatsQueries";

import { scopeDepuisQuery, urlDeSortieTunnel } from "./depart";
import { StepModele } from "./StepModele";
import { useSortieTunnel } from "./useSortieTunnel";
import { useWebinaireTunnel, WebinaireTunnelProvider } from "./WebinaireTunnelContext";
import { WebinaireTunnelLayout } from "./WebinaireTunnelLayout";

const PARAM_ETAPE = "etape";

function Tunnel() {
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const etape = useSearchParams()?.get(PARAM_ETAPE) === "infos" ? "infos" : "modele";
  const { user } = useAuth();
  const { depart, modele, choisirModele } = useWebinaireTunnel();
  const { demanderSortie, modale } = useSortieTunnel();

  // DREETS et DDETS organisent sur leur périmètre ; l'administrateur, sur le territoire d'où il est parti.
  const { data: compteurs } = useWebinaireModelesCompteurs(
    isAdminUser(user ?? null) ? scopeDepuisQuery(depart.query) : {}
  );

  const allerA = (suivante: "modele" | "infos") =>
    router.push(suivante === "modele" ? pathname : `${pathname}?${PARAM_ETAPE}=${suivante}`);

  // On ne saute pas l'étape du modèle : une adresse directe vers la suite y ramène.
  useEffect(() => {
    if (etape === "infos" && !modele) router.replace(pathname);
  }, [etape, modele, pathname, router]);

  const annuler = () => demanderSortie(() => router.push(urlDeSortieTunnel(depart)));

  return (
    <>
      {modale}
      {etape === "modele" ? (
        <WebinaireTunnelLayout
          etape={1}
          titre="Les infos de votre webinaire"
          etapeSuivante="Sélection des CFA"
          onAnnuler={annuler}
          pied={
            <Button size="large" disabled={!modele} onClick={() => allerA("infos")}>
              Continuer
            </Button>
          }
        >
          <StepModele modele={modele} onChoisir={choisirModele} compteurs={compteurs} />
        </WebinaireTunnelLayout>
      ) : (
        <WebinaireTunnelLayout
          etape={1}
          titre="Les infos de votre webinaire"
          etapeSuivante="Sélection des CFA"
          onAnnuler={annuler}
          pied={
            <Button priority="secondary" size="large" onClick={() => allerA("modele")}>
              Retour
            </Button>
          }
        >
          <p>La saisie des informations du webinaire arrive bientôt.</p>
        </WebinaireTunnelLayout>
      )}
    </>
  );
}

export function WebinaireTunnel() {
  return (
    <WebinaireTunnelProvider>
      <Tunnel />
    </WebinaireTunnelProvider>
  );
}
