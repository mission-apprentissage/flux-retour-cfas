"use client";

import { Button } from "@codegouvfr/react-dsfr/Button";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ORGANISATION_TYPE } from "shared/constants/organisations";
import { getOrganisationLabel, type IOrganisationCreate } from "shared/models/data/organisations.model";

import { useAuth } from "@/app/_context/UserContext";
import { isAdminUser } from "@/app/suivi-des-indicateurs/access";

import { useWebinaireModelesCompteurs } from "../hooks/useStatsQueries";

import { scopeDepuisQuery, urlDeSortieTunnel } from "./depart";
import { maintenantParis, titrePrerempli, validerInfos } from "./infos";
import { StepInfos } from "./StepInfos";
import { StepModele } from "./StepModele";
import { StepSelection } from "./StepSelection";
import { useSortieTunnel } from "./useSortieTunnel";
import { useWebinaireTunnel, WebinaireTunnelProvider } from "./WebinaireTunnelContext";
import { WebinaireTunnelLayout } from "./WebinaireTunnelLayout";

const PARAM_ETAPE = "etape";

type Etape = "modele" | "infos" | "selection" | "invitation";

const etapeDepuisUrl = (valeur: string | null | undefined): Etape =>
  valeur === "infos" || valeur === "selection" || valeur === "invitation" ? valeur : "modele";

function Tunnel() {
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const etape = etapeDepuisUrl(useSearchParams()?.get(PARAM_ETAPE));
  const { user } = useAuth();
  const {
    depart,
    modele,
    choisirModele,
    infos,
    modifierInfos,
    titreSaisi,
    saisirTitre,
    selection,
    visio,
    demanderSalleVisio,
  } = useWebinaireTunnel();
  const { demanderSortie, modale } = useSortieTunnel();
  const [continuerRefuse, setContinuerRefuse] = useState(false);

  // DREETS et DDETS organisent sur leur périmètre ; l'administrateur, sur le territoire d'où il est parti.
  const estAdmin = isAdminUser(user ?? null);
  const scope = useMemo(() => (estAdmin ? scopeDepuisQuery(depart.query) : {}), [estAdmin, depart.query]);
  const { data: compteurs } = useWebinaireModelesCompteurs(scope);

  // Le titre suit le modèle tant que l'organisateur n'y a pas touché ; il porte le nom de son organisation.
  const organisation =
    user?.organisation && user.organisation.type !== ORGANISATION_TYPE.ADMINISTRATEUR
      ? getOrganisationLabel(user.organisation as IOrganisationCreate)
      : null;
  const titre = titreSaisi ?? titrePrerempli(modele, organisation);

  const aujourdhui = maintenantParis(new Date()).date;
  const erreurs = useMemo(() => validerInfos(infos, titre, new Date()), [infos, titre]);
  const infosValides = Object.keys(erreurs).length === 0;

  const allerA = (suivante: Etape) =>
    router.push(suivante === "modele" ? pathname : `${pathname}?${PARAM_ETAPE}=${suivante}`);

  // On ne saute pas d'étape : une adresse directe vers la suite ramène à la première étape incomplète.
  useEffect(() => {
    if (etape !== "modele" && !modele) router.replace(pathname);
    else if (etape !== "modele" && etape !== "infos" && !infosValides)
      router.replace(`${pathname}?${PARAM_ETAPE}=infos`);
    else if (etape === "invitation" && !selection?.ids.size) router.replace(`${pathname}?${PARAM_ETAPE}=selection`);
  }, [etape, modele, infosValides, selection, pathname, router]);

  // La salle Visio est créée à l'arrivée sur l'étape des infos, une seule fois par tunnel.
  useEffect(() => {
    if (etape === "infos" && modele) demanderSalleVisio();
  }, [etape, modele, demanderSalleVisio]);

  const annuler = () => demanderSortie(() => router.push(urlDeSortieTunnel(depart)));

  const continuerDepuisInfos = () => {
    if (infosValides) {
      allerA("selection");
      return;
    }
    setContinuerRefuse(true);
    const premierChampEnErreur = (["date", "heureDebut", "heureFin", "titre", "lienVisio"] as const).find(
      (champ) => erreurs[champ]
    );
    if (premierChampEnErreur) document.getElementById(`webinaire-${premierChampEnErreur}`)?.focus();
  };

  return (
    <>
      {modale}
      {etape === "modele" && (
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
      )}
      {etape === "infos" && (
        <WebinaireTunnelLayout
          etape={1}
          titre="Les infos de votre webinaire"
          etapeSuivante="Sélection des CFA"
          onAnnuler={annuler}
          pied={
            <Button size="large" onClick={continuerDepuisInfos}>
              Continuer
            </Button>
          }
        >
          <StepInfos
            infos={infos}
            titre={titre}
            erreurs={erreurs}
            afficherToutesLesErreurs={continuerRefuse}
            aujourdhui={aujourdhui}
            visio={visio}
            onChangerInfos={modifierInfos}
            onChangerTitre={saisirTitre}
            onReessayerVisio={() => demanderSalleVisio({ relancer: true })}
          />
        </WebinaireTunnelLayout>
      )}
      {etape === "selection" && modele && (
        <StepSelection scope={scope} modele={modele} onAnnuler={annuler} onContinuer={() => allerA("invitation")} />
      )}
      {etape === "invitation" && (
        <WebinaireTunnelLayout
          etape={3}
          titre="Invitation et envoi"
          onAnnuler={annuler}
          pied={
            <Button priority="secondary" size="large" onClick={() => allerA("selection")}>
              Retour
            </Button>
          }
        >
          <p>La personnalisation de l&apos;invitation arrive bientôt.</p>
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
