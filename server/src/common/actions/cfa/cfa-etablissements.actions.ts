import type { Document } from "mongodb";
import type {
  CfaEligibilite,
  CfaEtablissementsSortBy,
  CfaListe,
  ICfaEtablissement,
} from "shared/models/data/nationalStats.model";

import { classifyCfa, loadCfaSegmentationFacts } from "@/common/actions/cfa/cfa-segmentation.actions";
import {
  buildCfaActifMatch,
  buildCfaTerritoireMatch,
  type CfaTerritoire,
  fetchDerniereActiviteByOrgId,
} from "@/common/actions/cfa/cfa-stats.actions";
import { buildOrganismeNatureFilter, buildOrganismeSearchFilter } from "@/common/actions/organismes/organismes.actions";
import { organismesDb } from "@/common/model/collections";

export interface CfaEtablissementsFilters extends CfaTerritoire {
  search?: string;
  natures?: string[];
  utilisateur?: boolean;
  qualiopi?: boolean;
  collabActive?: boolean;
  /** Liste de déploiement (à acquérir, à mobiliser…) : seuls les CFA qui y figurent sont retenus. */
  liste?: CfaListe;
  sortBy: CfaEtablissementsSortBy;
  sortOrder: "asc" | "desc";
}

const compareNullable = <T>(a: T | null, b: T | null, compare: (x: T, y: T) => number, direction: number) => {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  return compare(a, b) * direction;
};

const compareText = (a: string, b: string) => a.localeCompare(b, "fr", { sensitivity: "base" });

const ELIGIBILITE_RANG: Record<CfaEligibilite, number> = { oui: 2, a_completer: 1, non: 0 };

const ETABLISSEMENT_COMPARATORS: Record<
  CfaEtablissementsSortBy,
  (a: ICfaEtablissement, b: ICfaEtablissement, direction: number) => number
> = {
  nom: (a, b, direction) => compareNullable(a.nom, b.nom, compareText, direction),
  eligible: (a, b, direction) =>
    (ELIGIBILITE_RANG[a.eligible_collab] - ELIGIBILITE_RANG[b.eligible_collab]) * direction,
  compte: (a, b, direction) => (Number(a.compte_tba) - Number(b.compte_tba)) * direction,
  collaborations: (a, b, direction) => (a.nb_collaborations - b.nb_collaborations) * direction,
  activite: (a, b, direction) =>
    compareNullable(a.derniere_activite, b.derniere_activite, (x, y) => x.getTime() - y.getTime(), direction),
};

/**
 * Établissements du territoire filtrés et triés. L'éligibilité, le compte TBA et les collaborations sont calculés
 * pour chaque CFA : les filtres et tris dessus se font en mémoire. Les CFA sans activité arrivent toujours en dernier.
 */
export async function listCfaEtablissements({
  regions,
  departements,
  search,
  natures,
  utilisateur,
  qualiopi,
  collabActive,
  liste,
  sortBy,
  sortOrder,
}: CfaEtablissementsFilters): Promise<ICfaEtablissement[]> {
  const filters: Document[] = [buildCfaTerritoireMatch({ regions, departements }), buildCfaActifMatch()];
  if (natures?.length) filters.push(buildOrganismeNatureFilter(natures));
  if (qualiopi !== undefined) filters.push({ qualiopi: qualiopi ? true : { $ne: true } });
  if (search && search.trim().length >= 2) filters.push(buildOrganismeSearchFilter(search));

  const organismes = await organismesDb()
    .find(
      { $and: filters },
      {
        projection: {
          _id: 1,
          enseigne: 1,
          raison_sociale: 1,
          uai: 1,
          siret: 1,
          nature: 1,
          qualiopi: 1,
          is_allowed_collab: 1,
          collab_suspended_at: 1,
          "adresse.code_postal": 1,
          "adresse.commune": 1,
          "adresse.complete": 1,
          "adresse.region": 1,
          "adresse.departement": 1,
        },
      }
    )
    .toArray();
  const organismeIds = organismes.map((organisme) => organisme._id);

  const [facts, connexions] = await Promise.all([
    loadCfaSegmentationFacts(organismeIds),
    fetchDerniereActiviteByOrgId(organismeIds),
  ]);
  const now = new Date();

  const rows: ICfaEtablissement[] = [];
  for (const organisme of organismes) {
    const id = organisme._id.toString();
    const fact = facts.get(id);
    const { eligibilite, connecte, aCollabore, listes } = fact
      ? classifyCfa(fact, now)
      : { eligibilite: "non" as const, connecte: false, aCollabore: false, listes: null };
    if (liste && !listes?.[liste]) continue;
    rows.push({
      id,
      nom: (organisme.enseigne || organisme.raison_sociale)?.trim() || null,
      uai: organisme.uai ?? null,
      siret: organisme.siret,
      nature: organisme.nature ?? null,
      qualiopi: organisme.qualiopi ?? null,
      region: organisme.adresse?.region ?? null,
      departement: organisme.adresse?.departement ?? null,
      adresse: organisme.adresse
        ? {
            code_postal: organisme.adresse.code_postal,
            commune: organisme.adresse.commune,
            complete: organisme.adresse.complete,
          }
        : null,
      eligible_collab: eligibilite,
      compte_tba: connecte || aCollabore,
      collab_active: organisme.is_allowed_collab === true && !organisme.collab_suspended_at,
      nb_collaborations: fact?.nbCollaborations ?? 0,
      derniere_activite: connexions.get(id) ?? null,
    });
  }

  const direction = sortOrder === "asc" ? 1 : -1;
  const compare = ETABLISSEMENT_COMPARATORS[sortBy];
  return rows
    .filter((row) => utilisateur === undefined || row.compte_tba === utilisateur)
    .filter((row) => collabActive === undefined || row.nb_collaborations > 0 === collabActive)
    .sort((a, b) => compare(a, b, direction) || ETABLISSEMENT_COMPARATORS.nom(a, b, 1));
}
