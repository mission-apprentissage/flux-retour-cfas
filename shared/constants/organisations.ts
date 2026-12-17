import { sortAlphabeticallyBy } from "../utils/sortAlphabetically";

export const ORGANISATION_TYPE = {
  ORGANISME_FORMATION: "ORGANISME_FORMATION",
  TETE_DE_RESEAU: "TETE_DE_RESEAU",
  DREETS: "DREETS",
  DRAAF: "DRAAF",
  CONSEIL_REGIONAL: "CONSEIL_REGIONAL",
  CARIF_OREF_REGIONAL: "CARIF_OREF_REGIONAL",
  DRAFPIC: "DRAFPIC",
  DDETS: "DDETS",
  ACADEMIE: "ACADEMIE",
  OPERATEUR_PUBLIC_NATIONAL: "OPERATEUR_PUBLIC_NATIONAL",
  CARIF_OREF_NATIONAL: "CARIF_OREF_NATIONAL",
  ADMINISTRATEUR: "ADMINISTRATEUR",
  MISSION_LOCALE: "MISSION_LOCALE",
  ARML: "ARML",
  FRANCE_TRAVAIL: "FRANCE_TRAVAIL",
};

const ORGANISATION_TYPES_AVEC_ADMINISTRATEURS: string[] = [
  ORGANISATION_TYPE.ORGANISME_FORMATION,
  ORGANISATION_TYPE.DREETS,
  ORGANISATION_TYPE.DDETS,
];

export const organisationAvecAdministrateurs = (type: string | undefined): boolean =>
  !!type && ORGANISATION_TYPES_AVEC_ADMINISTRATEURS.includes(type);

const ORGANISATIONS_NATIONALES_MAP = {
  PREMIER_MINISTRE: "Services de la Première ministre",
  AGRICULTURE: "Ministère de l'Agriculture et de la Souveraineté alimentaire",
  ARMEES: "Ministère des Armées",
  CULTURE: "Ministère de la Culture",
  ECONOMIE: "Ministère de l'Économie, des Finances et de la Souveraineté industrielle et numérique",
  EDUC_NATIONALE: "Ministère de l'Éducation nationale et de la Jeunesse",
  ENSEIGNEMENT_SUP: "Ministère de l'Enseignement supérieur et de la Recherche",
  ETRANGERE: "Ministère de l'Europe et des Affaires étrangères",
  INTERIEUR: "Ministère de l'Intérieur et des Outre-mer",
  JUSTICE: "Ministère de la Justice",
  SANTE: "Ministère de la Santé et de la Prévention",
  SOLIDARITE: "Ministère des Solidarités, de l'Autonomie et des Personnes handicapées",
  SPORTS: "Ministère des Sports et des Jeux Olympiques et Paralympiques",
  PUBLIQUE: "Ministère de la Transformation et de la Fonction publiques",
  TRANSITITION_ECOLO: "Ministère de la Transition écologique et de la Cohésion des territoires",
  ENERGIE: "Ministère de la Transition énergétique",
  TRAVAIL: "Ministère du Travail, du Plein emploi et de l'Insertion",
};

export const ORGANISATIONS_NATIONALES = Object.values(ORGANISATIONS_NATIONALES_MAP).map((nom) => ({ nom, key: nom }));

export type OrganisationsNationalesKey = (typeof ORGANISATIONS_NATIONALES)[number]["key"];

export const ORGANISATIONS_NATIONALES_SORTED_BY_NAME = sortAlphabeticallyBy("nom", ORGANISATIONS_NATIONALES);
