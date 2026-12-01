import type { CfaListe } from "shared/models/data/nationalStats.model";

interface CfaListeDefinition {
  liste: CfaListe;
  /** Segment d'URL de la page de la liste. */
  slug: string;
  titre: string;
  /** Description courte, sous le compteur de la carte. */
  description: string;
  /** Description de la page de la liste. */
  descriptionPage: string;
  icone: string;
}

export const CFA_LISTES_DEFINITIONS: ReadonlyArray<CfaListeDefinition> = [
  {
    liste: "a_acquerir",
    slug: "a-acquerir",
    titre: "CFA à acquérir",
    description: "CFA éligibles qui n'ont pas encore créé leur compte pour collaborer",
    descriptionPage:
      "Retrouvez ici la liste des CFA qui sont éligibles à la collaboration mais qui n'ont pas encore de compte",
    icone: "fr-icon-send-plane-fill",
  },
  {
    liste: "a_mobiliser",
    slug: "a-mobiliser",
    titre: "CFA à mobiliser sur la collaboration",
    description: "CFA qui ont un compte mais n'ont pas collaboré",
    descriptionPage:
      "Retrouvez ici la liste des CFA éligibles qui ont un compte sur le Tableau de bord mais qui n'ont pas encore collaboré",
    icone: "fr-icon-checkbox-circle-fill",
  },
  {
    liste: "a_completer",
    slug: "a-completer",
    titre: "CFA à compléter",
    description: "CFA qui pourraient être éligibles si un utilisateur « Admin » est identifié",
    descriptionPage:
      "Retrouvez ici la liste des CFA qui pourraient être éligibles à la collaboration si un utilisateur « Admin » est identifié",
    icone: "fr-icon-pencil-fill",
  },
  {
    liste: "a_relancer",
    slug: "a-relancer",
    titre: "CFA à relancer",
    description: "CFA invités mais qui n'ont soit pas encore créé leur compte, soit pas encore collaboré",
    descriptionPage:
      "Retrouvez ici la liste des CFA invités depuis plus de 30 jours qui n'ont pas créé leur compte ou n'ont pas collaboré, ainsi que ceux dont la dernière collaboration remonte à plus de 30 jours",
    icone: "fr-icon-refresh-fill",
  },
];

export const cfaListeDefinition = (liste: CfaListe) =>
  CFA_LISTES_DEFINITIONS.find((definition) => definition.liste === liste)!;

export const cfaListeFromSlug = (slug: string) => CFA_LISTES_DEFINITIONS.find((definition) => definition.slug === slug);

/** `query` : filtres de l'URL (`?territoire=…`) reportés sur la page de la liste. */
export const cfaListeUrl = (liste: CfaListe, query = "") =>
  `/suivi-des-indicateurs/cfa/listes/${cfaListeDefinition(liste).slug}${query}`;
