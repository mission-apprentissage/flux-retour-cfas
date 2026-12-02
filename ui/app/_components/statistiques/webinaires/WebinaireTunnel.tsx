"use client";

import Alert from "@codegouvfr/react-dsfr/Alert";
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
import { messagePrerempli, objetPrerempli, validerInvitation } from "./invitation";
import { StepInfos } from "./StepInfos";
import { StepInvitation } from "./StepInvitation";
import { StepModele } from "./StepModele";
import { StepSelection } from "./StepSelection";
import { useSortieTunnel } from "./useSortieTunnel";
import { useWebinaireTunnel, WebinaireTunnelProvider } from "./WebinaireTunnelContext";
import { WebinaireTunnelLayout } from "./WebinaireTunnelLayout";

const PARAM_ETAPE = "etape";

type Etape = "modele" | "infos" | "selection" | "invitation" | "verification";

const etapeDepuisUrl = (valeur: string | null | undefined): Etape =>
  valeur === "infos" || valeur === "selection" || valeur === "invitation" || valeur === "verification"
    ? valeur
    : "modele";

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
    objetSaisi,
    saisirObjet,
    messageSaisi,
    saisirMessage,
    selection,
    visio,
    demanderSalleVisio,
  } = useWebinaireTunnel();
  const { demanderSortie, modale } = useSortieTunnel();
  const [continuerRefuse, setContinuerRefuse] = useState(false);
  const [invitationRefusee, setInvitationRefusee] = useState(false);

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

  // Comme le titre, l'objet et le message suivent le modèle tant que l'organisateur n'y a pas touché.
  const objet = objetSaisi ?? objetPrerempli(modele);
  const message = messageSaisi ?? messagePrerempli(modele, organisation);
  const erreursInvitation = useMemo(() => validerInvitation(objet, message), [objet, message]);
  const invitationValide = Object.keys(erreursInvitation).length === 0;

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
    else if ((etape === "invitation" || etape === "verification") && !selection?.ids.size)
      router.replace(`${pathname}?${PARAM_ETAPE}=selection`);
    else if (etape === "verification" && !invitationValide) router.replace(`${pathname}?${PARAM_ETAPE}=invitation`);
  }, [etape, modele, infosValides, selection, invitationValide, pathname, router]);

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

  const continuerDepuisInvitation = () => {
    if (invitationValide) {
      allerA("verification");
      return;
    }
    setInvitationRefusee(true);
    const premierChampEnErreur = (["objet", "message"] as const).find((champ) => erreursInvitation[champ]);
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
          onRetour={annuler}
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
          onRetour={() => allerA("modele")}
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
        <StepSelection
          scope={scope}
          modele={modele}
          onAnnuler={annuler}
          onRetour={() => allerA("infos")}
          onContinuer={() => allerA("invitation")}
        />
      )}
      {etape === "invitation" && selection && (
        <WebinaireTunnelLayout
          etape={3}
          titre="Invitation et envoi"
          etapeSuivante="Vérification"
          onAnnuler={annuler}
          onRetour={() => allerA("selection")}
          pied={
            <Button size="large" onClick={continuerDepuisInvitation}>
              Passer à la vérification
            </Button>
          }
        >
          <StepInvitation
            objet={objet}
            message={message}
            erreurs={erreursInvitation}
            afficherToutesLesErreurs={invitationRefusee}
            infos={infos}
            cfaIds={selection.ids}
            onChangerObjet={saisirObjet}
            onChangerMessage={saisirMessage}
          />
        </WebinaireTunnelLayout>
      )}
      {etape === "verification" && (
        <WebinaireTunnelLayout titre="Vérification" onAnnuler={annuler} onRetour={() => allerA("invitation")}>
          <Alert
            severity="info"
            title="Étape à venir"
            description="Le récapitulatif et l'envoi de l'invitation ne sont pas encore disponibles. Vos choix sont conservés si vous revenez en arrière."
          />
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
