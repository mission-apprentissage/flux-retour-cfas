/** Modèles de webinaire proposés à l'organisateur : chacun cible une situation de CFA. */
export const WEBINAIRE_MODELES = [
  "inviter_nouveaux_cfa",
  "mobiliser_premiere_collaboration",
  "relancer_cfa_peu_actifs",
  "sans_modele",
] as const;

export type WebinaireModele = (typeof WEBINAIRE_MODELES)[number];

/**
 * Textes provisoires des modèles, à faire valider par le PO : carte du choix de modèle et titre prérempli du webinaire.
 * Le nom de l'organisation de l'organisateur s'ajoute au titre : « … [Webinaire DDETS Gironde] ».
 */
export const WEBINAIRE_MODELES_DEFINITIONS: Record<
  WebinaireModele,
  { titre: string; description: string | null; titrePrerempli: string; criteres: readonly string[] }
> = {
  inviter_nouveaux_cfa: {
    titre: "Invitez de nouveaux CFA",
    description:
      "Invitez des CFA éligibles à la collaboration qui n'ont pas encore de compte pour collaborer avec les Missions Locales.",
    titrePrerempli:
      "Découvrez la plateforme de collaboration nationale avec les Missions Locales | Tableau de bord de l'apprentissage",
    criteres: ["CFA qui n'ont pas encore de compte TBA collab"],
  },
  mobiliser_premiere_collaboration: {
    titre: "Mobilisez des CFA pour leur première collaboration",
    description:
      "Des CFA ont créé leur compte pour collaborer avec les ML mais n'ont pas encore envoyé une seule collaboration ? Mobilisez-les avec un webinaire.",
    titrePrerempli:
      "Lancez votre première collaboration avec les Missions Locales | Tableau de bord de l'apprentissage",
    criteres: ["CFA avec un compte TBA collab", "Aucune collaboration envoyée"],
  },
  relancer_cfa_peu_actifs: {
    titre: "Relancez des CFA peu actifs",
    description:
      "Des CFA ont commencé à collaborer avec les ML mais ont abandonné depuis plus d'1 mois ? Relancez leur activité avec un webinaire.",
    titrePrerempli: "Reprenez votre collaboration avec les Missions Locales | Tableau de bord de l'apprentissage",
    criteres: ["CFA qui ont déjà collaboré", "Dernière collaboration il y a plus d'un mois"],
  },
  sans_modele: {
    titre: "Sans modèle",
    description: null,
    titrePrerempli: "Webinaire | Tableau de bord de l'apprentissage",
    criteres: ["CFA éligibles à la collaboration"],
  },
};
