import { ORGANISATION_TYPE } from "shared/constants/organisations";
import { REGIONS_WITH_SVG_SORTED } from "shared/constants/territoires";

import type { AuthContext } from "@/common/internal/AuthContext";

const INDICATEURS_ORGANISATION_TYPES: ReadonlyArray<string> = [
  ORGANISATION_TYPE.ARML,
  ORGANISATION_TYPE.DREETS,
  ORGANISATION_TYPE.DDETS,
  ORGANISATION_TYPE.ADMINISTRATEUR,
];

/** Utilisateur connecté ayant accès aux pages national, région et Mission Locale du suivi des indicateurs. */
export function isIndicateursUser(user: AuthContext | null): boolean {
  return !!user && INDICATEURS_ORGANISATION_TYPES.includes(user.organisation?.type ?? "");
}

export function isAdminUser(user: AuthContext | null): boolean {
  return user?.organisation?.type === ORGANISATION_TYPE.ADMINISTRATEUR;
}

const WEBINAIRE_ORGANISATION_TYPES: ReadonlyArray<string> = [
  ORGANISATION_TYPE.ADMINISTRATEUR,
  ORGANISATION_TYPE.DREETS,
  ORGANISATION_TYPE.DDETS,
];

/** Organiser un webinaire et y inviter des CFA : l'administrateur, la DREETS et la DDETS, jamais l'ARML. */
export function peutOrganiserWebinaire(user: AuthContext | null): boolean {
  return !!user && WEBINAIRE_ORGANISATION_TYPES.includes(user.organisation?.type ?? "");
}

export const ADMIN_DEFAULT_REGION_CODE = "84";

/** Toutes les régions : les chiffres agrégés sont ouverts à tous les profils, quel que soit leur territoire. */
export const TOUTES_REGIONS_CODES = REGIONS_WITH_SVG_SORTED.map((region) => region.code);
