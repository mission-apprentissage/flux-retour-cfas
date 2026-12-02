import { DEPARTEMENTS_BY_CODE } from "shared/constants/territoires";
import type { ICfaDejaInvite } from "shared/models/data/nationalStats.model";

import type { StatsScope } from "../hooks/useStatsQueries";
import { getRegionLabel } from "../utils";

/** La liste suggérée par le modèle, ou celle que l'organisateur compose lui-même parmi tous les CFA invitables. */
export type ModeSelection = "suggeree" | "personnalisee";

export interface SelectionWebinaire {
  mode: ModeSelection;
  /** CFA cochés. */
  ids: ReadonlySet<string>;
  /** CFA déjà invités à un autre webinaire que l'organisateur a choisi d'inviter quand même. */
  confirmes: ReadonlySet<string>;
}

export const SELECTION_VIDE: Pick<SelectionWebinaire, "ids" | "confirmes"> = {
  ids: new Set(),
  confirmes: new Set(),
};

/**
 * Parmi les CFA cochés, ceux déjà invités à un webinaire à venir : `enAttente` attend la décision de l'organisateur,
 * `confirmes` sera invité malgré tout.
 */
export function classerDejaInvites(
  dejaInvites: ICfaDejaInvite[],
  selection: Pick<SelectionWebinaire, "ids" | "confirmes">
) {
  const coches = dejaInvites.filter(({ id }) => selection.ids.has(id));
  return {
    enAttente: coches.filter(({ id }) => !selection.confirmes.has(id)),
    confirmes: coches.filter(({ id }) => selection.confirmes.has(id)),
  };
}

/** Territoire des critères : le périmètre de l'organisateur, sinon le territoire d'où l'administrateur est parti. */
export function libelleTerritoire(
  { type, regions, codeDepartement }: { type?: string; regions: string[]; codeDepartement?: string },
  scope: StatsScope
): string {
  const departement = type === "DDETS" ? codeDepartement : scope.departement;
  if (departement) {
    const nom = DEPARTEMENTS_BY_CODE[departement as keyof typeof DEPARTEMENTS_BY_CODE]?.nom ?? departement;
    return `Département ${nom} (${departement})`;
  }
  const region = type === "DREETS" ? (regions.length === 1 ? regions[0] : undefined) : scope.region;
  if (region) return `Région ${getRegionLabel(region)}`;
  return type === "DREETS" && regions.length > 1 ? `${regions.length} régions` : "France entière";
}
