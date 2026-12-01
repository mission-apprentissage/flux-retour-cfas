/** Modèles de webinaire proposés à l'organisateur : chacun cible une situation de CFA. */
export const WEBINAIRE_MODELES = [
  "inviter_nouveaux_cfa",
  "mobiliser_premiere_collaboration",
  "relancer_cfa_peu_actifs",
  "sans_modele",
] as const;

export type WebinaireModele = (typeof WEBINAIRE_MODELES)[number];

/** Textes provisoires des cartes du choix de modèle, à faire valider par le PO. */
export const WEBINAIRE_MODELES_DEFINITIONS: Record<WebinaireModele, { titre: string; description: string | null }> = {
  inviter_nouveaux_cfa: {
    titre: "Invitez de nouveaux CFA",
    description:
      "Invitez des CFA éligibles à la collaboration qui n'ont pas encore de compte pour collaborer avec les Missions Locales.",
  },
  mobiliser_premiere_collaboration: {
    titre: "Mobilisez des CFA pour leur première collaboration",
    description:
      "Des CFA ont créé leur compte pour collaborer avec les ML mais n'ont pas encore envoyé une seule collaboration ? Mobilisez-les avec un webinaire.",
  },
  relancer_cfa_peu_actifs: {
    titre: "Relancez des CFA peu actifs",
    description:
      "Des CFA ont commencé à collaborer avec les ML mais ont abandonné depuis plus d'1 mois ? Relancez leur activité avec un webinaire.",
  },
  sans_modele: { titre: "Sans modèle", description: null },
};
