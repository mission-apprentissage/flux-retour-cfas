/** Modèles de webinaire proposés à l'organisateur : chacun cible une situation de CFA. */
export const WEBINAIRE_MODELES = [
  "inviter_nouveaux_cfa",
  "mobiliser_premiere_collaboration",
  "relancer_cfa_peu_actifs",
  "sans_modele",
] as const;

export type WebinaireModele = (typeof WEBINAIRE_MODELES)[number];

/** Contact de l'équipe du Tableau de bord, ajouté à toute invitation sans que l'organisateur puisse le modifier. */
export const WEBINAIRE_CONTACT_EQUIPE = "tableaudebord@apprentissage.beta.gouv.fr";

/** Page publique de préinscription, commune à tous les webinaires, à la racine du Tableau de bord. */
export const WEBINAIRE_PREINSCRIPTION_CHEMIN = "/webinaires";

/** Signature du message d'invitation quand l'organisateur n'a pas d'organisation territoriale (l'administrateur). */
export const WEBINAIRE_SIGNATURE_PAR_DEFAUT = "L'équipe du Tableau de bord de l'apprentissage";

/**
 * Textes provisoires des modèles, à faire valider par le PO : carte du choix de modèle, titre prérempli du webinaire,
 * objet et message de l'invitation. Le nom de l'organisation de l'organisateur s'ajoute au titre
 * (« … [Webinaire DDETS Gironde] ») et signe le message.
 */
export const WEBINAIRE_MODELES_DEFINITIONS: Record<
  WebinaireModele,
  {
    titre: string;
    description: string | null;
    titrePrerempli: string;
    criteres: readonly string[];
    objetInvitation: string;
    messageInvitation: string;
  }
> = {
  inviter_nouveaux_cfa: {
    titre: "Invitez de nouveaux CFA",
    description:
      "Invitez des CFA éligibles à la collaboration qui n'ont pas encore de compte pour collaborer avec les Missions Locales.",
    titrePrerempli:
      "Découvrez la plateforme de collaboration nationale avec les Missions Locales | Tableau de bord de l'apprentissage",
    criteres: ["CFA qui n'ont pas encore de compte TBA collab"],
    objetInvitation:
      "Invitation à un webinaire : collaborez avec les Missions Locales sur le Tableau de bord de l'apprentissage",
    messageInvitation:
      "Bonjour,\n\nVotre établissement est éligible à la collaboration avec les Missions Locales sur le Tableau de bord de l'apprentissage, mais n'y a pas encore de compte.\n\nNous organisons un webinaire pour vous présenter la plateforme, vous montrer comment signaler aux Missions Locales les jeunes en rupture ou à risque de rupture, et répondre à vos questions.",
  },
  mobiliser_premiere_collaboration: {
    titre: "Mobilisez des CFA pour leur première collaboration",
    description:
      "Des CFA ont créé leur compte pour collaborer avec les ML mais n'ont pas encore envoyé une seule collaboration ? Mobilisez-les avec un webinaire.",
    titrePrerempli:
      "Lancez votre première collaboration avec les Missions Locales | Tableau de bord de l'apprentissage",
    criteres: ["CFA avec un compte TBA collab", "Aucune collaboration envoyée"],
    objetInvitation: "Invitation à un webinaire : lancez votre première collaboration avec les Missions Locales",
    messageInvitation:
      "Bonjour,\n\nVotre établissement a créé son compte sur le Tableau de bord de l'apprentissage mais n'a pas encore envoyé de collaboration à une Mission Locale.\n\nNous organisons un webinaire pour vous accompagner pas à pas dans votre première collaboration et répondre à vos questions.",
  },
  relancer_cfa_peu_actifs: {
    titre: "Relancez des CFA peu actifs",
    description:
      "Des CFA ont commencé à collaborer avec les ML mais ont abandonné depuis plus d'1 mois ? Relancez leur activité avec un webinaire.",
    titrePrerempli: "Reprenez votre collaboration avec les Missions Locales | Tableau de bord de l'apprentissage",
    criteres: ["CFA qui ont déjà collaboré", "Dernière collaboration il y a plus d'un mois"],
    objetInvitation: "Invitation à un webinaire : reprenez votre collaboration avec les Missions Locales",
    messageInvitation:
      "Bonjour,\n\nVotre établissement collaborait avec les Missions Locales sur le Tableau de bord de l'apprentissage, mais n'a pas envoyé de collaboration depuis plus d'un mois.\n\nNous organisons un webinaire pour faire le point sur la plateforme, présenter ses nouveautés et répondre à vos questions.",
  },
  sans_modele: {
    titre: "Sans modèle",
    description: null,
    titrePrerempli: "Webinaire | Tableau de bord de l'apprentissage",
    criteres: ["CFA éligibles à la collaboration"],
    objetInvitation: "Invitation à un webinaire sur le Tableau de bord de l'apprentissage",
    messageInvitation:
      "Bonjour,\n\nNous organisons un webinaire sur la collaboration entre les CFA et les Missions Locales sur le Tableau de bord de l'apprentissage.\n\nNous vous y attendons pour échanger et répondre à vos questions.",
  },
};
