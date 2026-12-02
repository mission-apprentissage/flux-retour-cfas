import { calculatePercentage } from "shared/utils/stats";

export const COLOR_PALETTE = {
  GREY: "var(--text-default-grey)",
  SUCCESS: "var(--text-default-success)",
  ERROR: "var(--text-default-error)",
  ML_INACTIVE: "#E3E3FD",
  GREEN_DARK: "#18753C",
  GREEN_LIGHT: "#68A532",
  RED_DARK: "#CE0500",
  RED_LIGHT: "#F95C5E",
  PINK_LIGHT: "#FFB6B6",
  YELLOW: "#FFD666",
  GREY_LIGHT: "#C4C4C4",
  GREY_NEUTRAL: "#666666",
} as const;

export const COLORS = {
  GREY: COLOR_PALETTE.GREY,
  SUCCESS: COLOR_PALETTE.SUCCESS,
  ERROR: COLOR_PALETTE.ERROR,
} as const;

export { calculatePercentage };

export function getPercentageColor(current: number, previous: number): string {
  if (current === previous) return COLORS.GREY;
  return current > previous ? COLORS.SUCCESS : COLORS.ERROR;
}

export function getVariationColorFromString(variation: string): string {
  if (variation.startsWith("+")) return COLOR_PALETTE.GREEN_DARK;
  if (variation.startsWith("-")) return COLOR_PALETTE.RED_DARK;
  return COLOR_PALETTE.GREY_NEUTRAL;
}

export const DOSSIERS_TRAITES_COLORS = {
  rdv_pris: COLOR_PALETTE.GREEN_DARK,
  nouveau_projet: COLOR_PALETTE.GREEN_LIGHT,
  contacte_sans_retour: COLOR_PALETTE.YELLOW,
  injoignables: COLOR_PALETTE.RED_LIGHT,
  coordonnees_incorrectes: COLOR_PALETTE.PINK_LIGHT,
  autre_avec_contact: COLOR_PALETTE.GREY_LIGHT,
  cherche_contrat: "#F4A261",
  reorientation: "#2A9D8F",
  ne_veut_pas_accompagnement: "#E76F51",
} as const;

export const DOSSIERS_TRAITES_LABELS = {
  rdv_pris: "Rendez-vous pris",
  nouveau_projet: "Nouveau projet",
  contacte_sans_retour: "À recontacter",
  injoignables: "Injoignables",
  coordonnees_incorrectes: "Mauvaises coordonnées",
  autre_avec_contact: "Autre",
  cherche_contrat: "Cherche un contrat",
  reorientation: "Réorientation",
  ne_veut_pas_accompagnement: "Refuse l'accompagnement",
} as const;

export const DOSSIERS_TRAITES_DESCRIPTIONS = {
  rdv_pris:
    "La Mission Locale a réussi à contacter le jeune et à convenir d'un rendez-vous pour commencer ou poursuivre un accompagnement.",
  nouveau_projet:
    "Le jeune a un nouveau projet en cours. Soit il a retrouvé un nouveau contrat. Soit il est en cours de rescolarisation.\nCe jeune ne nécessite pas d'accompagnement de la Mission Locale.",
  contacte_sans_retour:
    "Le jeune a été contacté une fois par la Mission Locale mais n'a pas donné de réponse. La Mission Locale a prévu de relancer la démarche de contact d'ici peu.",
  injoignables:
    "La Mission Locale a tenté de contacter le jeune à plusieurs reprises et de différentes manières mais n'a jamais obtenu de réponse.\nElle marque ce dossier comme traité mais le jeune sera resté injoignable.",
  coordonnees_incorrectes:
    "La Mission Locale a tenté de contacter le jeune mais les coordonnées fournies par le CFA sont incorrectes et par conséquent ne lui permettent pas d'atteindre ce jeune.\nMalheureusement la Mission Locale n'a pas la possibilité de chercher d'autre moyen de le contacter.",
  autre_avec_contact:
    "NB : Cette catégorie de traitement de dossier a vocation à être supprimée dans la démarche d'amélioration continue du service du Tableau de bord de l'apprentissage.\nUne Mission Locale peut marquer un dossier comme traité avec le motif \"Autre\" (auquel s'ajoute parfois un commentaire). Ce motif couvre principalement des cas exceptionnels comme des déménagements, des décès, des situations socio-professionnelles trop spéciales.\nPour améliorer nos synthèses vous retrouvez actuellement la prise en compte de la raison pour limiter l'utilisation de cette catégorie \"Autre\".",
  cherche_contrat:
    "Le jeune cherche toujours un contrat d'apprentissage ou un emploi mais ne souhaite pas l'aide de la Mission Locale pour le moment.",
  reorientation:
    "Le jeune se réoriente vers un autre projet professionnel ou de formation mais ne souhaite pas être aidé par la Mission Locale.",
  ne_veut_pas_accompagnement:
    "Le jeune a explicitement indiqué qu'il ne souhaitait pas être accompagné par la Mission Locale.",
} as const;

export const DOSSIERS_TRAITES_V2_COLORS = {
  rdv_pris: COLOR_PALETTE.GREEN_DARK,
  projet_pro_securise: COLOR_PALETTE.GREEN_LIGHT,
  ne_souhaite_pas_accompagnement: COLOR_PALETTE.PINK_LIGHT,
  a_recontacter: COLOR_PALETTE.YELLOW,
  injoignable: COLOR_PALETTE.RED_LIGHT,
  autre: COLOR_PALETTE.GREY_LIGHT,
} as const;

export const DOSSIERS_TRAITES_V2_LABELS = {
  rdv_pris: "Rendez-vous pris",
  projet_pro_securise: "Projet pro déjà sécurisé",
  ne_souhaite_pas_accompagnement: "Ne souhaite pas être accompagné",
  a_recontacter: "À recontacter",
  injoignable: "Injoignable",
  autre: "Autre",
} as const;

export const DOSSIERS_TRAITES_V2_DESCRIPTIONS = {
  rdv_pris:
    "La Mission Locale a réussi à contacter le jeune et a convenu d'un rendez-vous pour commencer ou poursuivre un accompagnement.",
  projet_pro_securise:
    "Au moment où la Mission Locale a contacté le jeune, celui-ci a déjà retrouvé une situation professionnelle stable :\n• Soit un nouveau contrat d'apprentissage\n• Soit un CDD ou CDI signé\n\n→ Ce jeune ne sollicite pas d'accompagnement de la Mission Locale.",
  ne_souhaite_pas_accompagnement:
    "La Mission Locale a réussi à contacter le jeune mais celui-ci a précisé à la Mission Locale qu'il ne souhaitait pas être accompagné.",
  a_recontacter:
    "Le jeune a été contacté une ou plusieurs fois par la Mission Locale mais n'a pas encore donné de réponse. La Mission Locale a prévu de le recontacter.",
  injoignable:
    "La Mission Locale a tenté de contacter le jeune mais n'a pas réussi à le joindre.\n\nSoit les coordonnées du jeune renseignées par son CFA ne sont pas correctes et ne permettent pas à la Mission Locale de le contacter.\n\nSoit le jeune a été contacté à plusieurs reprises mais les sollicitations de la Mission Locale sont restées sans réponse.",
  autre:
    "Le jeune a été contacté mais le rendez-vous n'a pas pu être pris pour une raison exceptionnelle (déménagement, situation changée etc).",
} as const;

export const TRAITEMENT_SEGMENTS_V2 = [
  { key: "rdv_pris" as const, label: "RDV pris", color: DOSSIERS_TRAITES_V2_COLORS.rdv_pris },
  {
    key: "projet_pro_securise" as const,
    label: "Projet pro déjà sécurisé",
    color: DOSSIERS_TRAITES_V2_COLORS.projet_pro_securise,
  },
  {
    key: "ne_souhaite_pas_accompagnement" as const,
    label: "Ne souhaite pas être accompagné",
    color: DOSSIERS_TRAITES_V2_COLORS.ne_souhaite_pas_accompagnement,
  },
  { key: "a_recontacter" as const, label: "À recontacter", color: DOSSIERS_TRAITES_V2_COLORS.a_recontacter },
  { key: "injoignable" as const, label: "Injoignable", color: DOSSIERS_TRAITES_V2_COLORS.injoignable },
  { key: "autre" as const, label: "Autre", color: DOSSIERS_TRAITES_V2_COLORS.autre },
] as const;

export const SITUATIONS_COLLAB: ReadonlyArray<{
  key:
    | "rupture"
    | "abandon"
    | "prevention_inevitable"
    | "prevention_tres_eleve"
    | "prevention_modere"
    | "besoin_aide_hors_rupture";
  label: string;
  sublabel?: string;
  color: string;
}> = [
  { key: "rupture" as const, label: "Rupture de contrat", color: COLOR_PALETTE.YELLOW },
  { key: "abandon" as const, label: "Abandon", color: COLOR_PALETTE.RED_DARK },
  {
    key: "prevention_inevitable" as const,
    label: "Prévention de rupture",
    sublabel: "Risque : inévitable",
    color: "#E4794A",
  },
  {
    key: "prevention_tres_eleve" as const,
    label: "Prévention de rupture",
    sublabel: "Risque : très élevé",
    color: "#F4A261",
  },
  { key: "prevention_modere" as const, label: "Prévention de rupture", sublabel: "Risque : modéré", color: "#FCC9A0" },
  { key: "besoin_aide_hors_rupture" as const, label: "Besoin d'aide hors rupture", color: COLOR_PALETTE.PINK_LIGHT },
] as const;

export const RUPTURANTS_COLORS = {
  a_traiter: COLOR_PALETTE.ML_INACTIVE,
  traites: "#00A95F",
} as const;

export const RUPTURANTS_LABELS = {
  a_traiter: "À traiter",
  traites: "Traités",
} as const;

export const WHATSAPP_RESPONSE_COLORS = {
  callback: COLOR_PALETTE.GREEN_DARK,
  no_help: COLOR_PALETTE.YELLOW,
  no_response: COLOR_PALETTE.GREY_LIGHT,
  opted_out: COLOR_PALETTE.RED_DARK,
} as const;

export const WHATSAPP_RESPONSE_LABELS = {
  callback: "Demande de rappel",
  no_help: "Ne souhaite pas d'aide",
  no_response: "Pas de réponse",
  opted_out: "Désinscrit (STOP)",
} as const;

export const WHATSAPP_OUTCOMES_COLORS = {
  rdv_pris: COLOR_PALETTE.GREEN_DARK,
  nouveau_projet: COLOR_PALETTE.GREEN_LIGHT,
  deja_accompagne: "#6A6AF4",
  injoignable: COLOR_PALETTE.RED_LIGHT,
  coordonnees_incorrect: COLOR_PALETTE.PINK_LIGHT,
  autre: COLOR_PALETTE.GREY_LIGHT,
  en_attente: COLOR_PALETTE.GREY_NEUTRAL,
} as const;

export const WHATSAPP_OUTCOMES_LABELS = {
  rdv_pris: "RDV pris",
  nouveau_projet: "Nouveau projet",
  deja_accompagne: "Déjà accompagné",
  injoignable: "Injoignable",
  coordonnees_incorrect: "Coordonnées incorrectes",
  autre: "Autre",
  en_attente: "En attente de traitement",
} as const;

export const STATS_LAUNCH_DATE_LABEL = "mai 2025";

export const NATURE_LABELS: Record<string, string> = {
  responsable: "Responsable",
  formateur: "Formateur",
  responsable_formateur: "Responsable formateur",
  lieu_formation: "Lieu de formation",
  inconnue: "Inconnue",
};

/** Définitions des infobulles de déploiement, partagées par les cartes et les en-têtes de tableaux. */
export const ML_ACTIVES_DEFINITION =
  "Missions Locales dont l'accès est activé : elles ont au moins un compte utilisateur sur le Tableau de bord de l'apprentissage";

export const ML_ENGAGEES_DEFINITION =
  "Missions Locales qui ont actuellement un taux de traitement de dossiers de la plateforme TBA supérieur ou égal à 70%";

export const CFA_ESTIMATION_DEFINITION =
  "Établissements ouverts et présents au Référentiel de l'apprentissage, qui ont une offre publiée au catalogue de l'apprentissage, des effectifs sur l'année scolaire en cours ou la précédente, ou un compte sur le Tableau de bord.";

export const CFA_COMPATIBLES_DEFINITION =
  "Un CFA de nature autre que responsable pour lequel des effectifs sont lisibles et disponibles soit via DECA, soit via son ERP. Certains CFA ne remplissent pas ces conditions techniques, qui sont celles actuelles du TBA.";

export const CFA_AVEC_COMPTE_DEFINITION =
  "CFA éligibles à la collaboration dont un utilisateur s'est connecté depuis le 20/09/2026, ou qui ont déjà collaboré.";

export const CFA_ELIGIBLE_COLLAB_DEFINITION = `${CFA_COMPATIBLES_DEFINITION} « À compléter » : aucun contact « Admin » n'est encore identifié pour ce CFA.`;

export const CFA_COMPTE_TBA_COLLAB_DEFINITION =
  "CFA dont un utilisateur s'est connecté depuis le 20/09/2026, ou qui ont déjà collaboré.";

export const NATURE_OPTIONS = [
  { value: "responsable", label: "Responsable" },
  { value: "formateur", label: "Formateur" },
  { value: "responsable_formateur", label: "Responsable formateur" },
  { value: "lieu_formation", label: "Lieu de formation" },
  { value: "inconnue", label: "Inconnue" },
];

export const COLLABORATION_OPTIONS = [
  { value: "oui", label: "Actives" },
  { value: "non", label: "Aucune" },
];
