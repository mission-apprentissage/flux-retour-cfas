import {
  WEBINAIRE_MODELES_DEFINITIONS,
  WEBINAIRE_PREINSCRIPTION_CHEMIN,
  WEBINAIRE_SIGNATURE_PAR_DEFAUT,
  type WebinaireModele,
} from "shared/constants/webinaires";

import type { InfosWebinaire } from "./infos";

export type ChampInvitation = "objet" | "message";

export type ErreursInvitation = Partial<Record<ChampInvitation, string>>;

const OBJET_LONGUEUR_MAX = 200;
const MESSAGE_LONGUEUR_MAX = 5000;

/** Objet proposé pour le modèle choisi. */
export const objetPrerempli = (modele: WebinaireModele | null) =>
  WEBINAIRE_MODELES_DEFINITIONS[modele ?? "sans_modele"].objetInvitation;

/** Message proposé pour le modèle choisi, signé de l'organisation de l'organisateur. */
export const messagePrerempli = (modele: WebinaireModele | null, organisation?: string | null) =>
  `${WEBINAIRE_MODELES_DEFINITIONS[modele ?? "sans_modele"].messageInvitation}\n\nCordialement,\n${
    organisation ?? WEBINAIRE_SIGNATURE_PAR_DEFAUT
  }`;

/** Manques de l'étape : un objet et un message, de longueur raisonnable. */
export function validerInvitation(objet: string, message: string): ErreursInvitation {
  const erreurs: ErreursInvitation = {};

  if (!objet.trim()) erreurs.objet = "Indiquez l'objet de l'invitation";
  else if (objet.trim().length > OBJET_LONGUEUR_MAX) {
    erreurs.objet = `L'objet ne doit pas dépasser ${OBJET_LONGUEUR_MAX} caractères`;
  }

  if (!message.trim()) erreurs.message = "Rédigez le message de l'invitation";
  else if (message.trim().length > MESSAGE_LONGUEUR_MAX) {
    erreurs.message = `Le message ne doit pas dépasser ${MESSAGE_LONGUEUR_MAX} caractères`;
  }

  return erreurs;
}

/** « 10 h 00 », comme dans le courriel : les champs natifs donnent « 10:00 ». */
const libelleHeure = (heure: string) => heure.replace(":", " h ");

/** « mardi 15 décembre 2026, de 10 h 00 à 11 h 00 » ; vide tant que la date et les heures ne sont pas saisies. */
export function libelleCreneau({
  date,
  heureDebut,
  heureFin,
}: Pick<InfosWebinaire, "date" | "heureDebut" | "heureFin">) {
  if (!date || !heureDebut || !heureFin) return "";
  // Midi UTC : le jour affiché ne dépend ni du fuseau du navigateur ni de l'heure d'été.
  const jour = new Date(`${date}T12:00:00Z`).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return `${jour}, de ${libelleHeure(heureDebut)} à ${libelleHeure(heureFin)}`;
}

/** Adresse de la page publique de préinscription, sur le même domaine que le Tableau de bord. */
export const adressePreinscription = (baseUrl: string) => `${baseUrl}${WEBINAIRE_PREINSCRIPTION_CHEMIN}`;
