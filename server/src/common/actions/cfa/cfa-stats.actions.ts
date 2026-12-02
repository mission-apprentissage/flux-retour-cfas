import { ObjectId } from "bson";
import type { Document } from "mongodb";
import { STATUT_PRESENCE_REFERENTIEL } from "shared/constants/organisme";
import type {
  CfaEtablissementsSortBy,
  ICfaAdoptionStats,
  ICfaEtablissement,
  ICfaEtablissementExport,
  StatsPeriod,
} from "shared/models/data/nationalStats.model";
import { normalizeToUTCDay } from "shared/utils/date";

import {
  buildDossierEnvoyeMatch,
  fetchCollaborationsByOrgId,
} from "@/common/actions/admin/collaborations/collaboration-stats.actions";
import { listerCfaPurges, moisAvant } from "@/common/actions/mission-locale/mission-locale-purges-stats.actions";
import {
  calculateStartDateAsync,
  calculatePreviousStartDate,
  createEtatStatWithVariation,
  type Territoire,
} from "@/common/actions/mission-locale/mission-locale-stats.helpers";
import { findEligibleOrganismes } from "@/common/actions/organismes/deca-cfa-eligibility";
import { buildOrganismeNatureFilter, buildOrganismeSearchFilter } from "@/common/actions/organismes/organismes.actions";
import { missionLocaleEffectifsDb, organisationsDb, organismesDb, usersMigrationDb } from "@/common/model/collections";

export type CfaTerritoire = Territoire;

/**
 * Établissements de formation retenus sur un territoire : présents dans le référentiel et non fermés.
 */
export const buildCfaTerritoireMatch = ({ regions, departements }: CfaTerritoire = {}) => ({
  est_dans_le_referentiel: STATUT_PRESENCE_REFERENTIEL.PRESENT,
  ferme: { $ne: true },
  ...(regions?.length ? { "adresse.region": { $in: regions } } : {}),
  ...(departements?.length ? { "adresse.departement": { $in: departements } } : {}),
});

export const buildCfaActifMatch = () => ({
  $or: [{ formations_count: { $gt: 0 } }, { effectifs_annees_actives_count: { $gt: 0 } }, { has_account: true }],
});

const countOrganismesWithCollaboration = async (organismeIds: ObjectId[], endExclusive: Date) => {
  if (organismeIds.length === 0) return 0;
  const [vivants, purges] = await Promise.all([
    missionLocaleEffectifsDb().distinct(
      "effectif_snapshot.organisme_id",
      buildDossierEnvoyeMatch(endExclusive, organismeIds, null)
    ),
    listerCfaPurges({ organismeIds }, { jusqua: moisAvant(endExclusive) }),
  ]);
  return new Set([...vivants, ...purges].map(String)).size;
};

/** CFA dont l'organisation compte un utilisateur confirmé avant `endExclusive` (date de confirmation, à défaut de création). */
const countOrganismesWithAccount = async (organismeIds: ObjectId[], endExclusive: Date) => {
  if (organismeIds.length === 0) return 0;

  const organisations = await organisationsDb()
    .find(
      { type: "ORGANISME_FORMATION", organisme_id: { $in: organismeIds.map((id) => id.toString()) } },
      { projection: { _id: 1, organisme_id: 1 } }
    )
    .toArray();
  if (organisations.length === 0) return 0;

  const premiersComptes = await usersMigrationDb()
    .aggregate<{ _id: ObjectId }>([
      {
        $match: {
          organisation_id: { $in: organisations.map((organisation) => organisation._id) },
          account_status: "CONFIRMED",
        },
      },
      { $group: { _id: "$organisation_id", premier: { $min: { $ifNull: ["$confirmed_at", "$created_at"] } } } },
      { $match: { premier: { $lt: endExclusive } } },
    ])
    .toArray();

  const organisationIds = new Set(premiersComptes.map((row) => row._id.toString()));
  const organismesAvecCompte = organisations
    .filter((organisation) => organisationIds.has(organisation._id.toString()))
    .map((organisation) => (organisation as { organisme_id?: string }).organisme_id);
  return new Set(organismesAvecCompte).size;
};

export async function getCfaAdoptionStats(
  period: StatsPeriod,
  territoire: Territoire = {}
): Promise<ICfaAdoptionStats> {
  const evaluationDate = normalizeToUTCDay(new Date());
  const startDate = await calculateStartDateAsync(period, evaluationDate);

  const organismes = await organismesDb()
    .find(
      { $and: [buildCfaTerritoireMatch(territoire), buildCfaActifMatch()] },
      { projection: { _id: 1, has_account: 1 } }
    )
    .toArray();
  const organismeIds = organismes.map((organisme) => organisme._id);

  const previousStartDate = calculatePreviousStartDate(period, startDate);
  const comparable = !!previousStartDate;
  const [eligibles, avecCollaboration, avecCollaborationDebut, avecCompteDebut] = await Promise.all([
    organismeIds.length ? findEligibleOrganismes(organismeIds) : Promise.resolve([]),
    countOrganismesWithCollaboration(organismeIds, new Date()),
    countOrganismesWithCollaboration(organismeIds, startDate),
    countOrganismesWithAccount(organismeIds, startDate),
  ]);

  return {
    estimation: organismes.length,
    compatibles: eligibles.length,
    avec_compte: createEtatStatWithVariation(
      organismes.filter((organisme) => organisme.has_account === true).length,
      avecCompteDebut,
      comparable
    ),
    avec_collaboration: createEtatStatWithVariation(avecCollaboration, avecCollaborationDebut, comparable),
    period,
  };
}

export interface CfaEtablissementsFilters extends CfaTerritoire {
  search?: string;
  natures?: string[];
  utilisateur?: boolean;
  qualiopi?: boolean;
  collabActive?: boolean;
  sortBy: CfaEtablissementsSortBy;
  sortOrder: "asc" | "desc";
}

/**
 * Dernière activité réelle des CFA (consultation d'une fiche jeune, collaboration), par organisme. Tant qu'aucune
 * activité n'a été enregistrée pour une organisation, on se replie sur la dernière connexion de ses utilisateurs.
 */
export const fetchDerniereActiviteByOrgId = async (organismeIds: ObjectId[]): Promise<Map<string, Date>> => {
  if (organismeIds.length === 0) return new Map();

  const organisations = await organisationsDb()
    .find(
      { type: "ORGANISME_FORMATION", organisme_id: { $in: organismeIds.map((id) => id.toString()) } },
      { projection: { _id: 1, organisme_id: 1, derniere_activite: 1 } }
    )
    .toArray();
  if (organisations.length === 0) return new Map();

  const connexions = await usersMigrationDb()
    .aggregate<{ _id: ObjectId; last: Date }>([
      {
        $match: {
          organisation_id: { $in: organisations.map((organisation) => organisation._id) },
          account_status: "CONFIRMED",
          last_connection: { $ne: null },
        },
      },
      { $group: { _id: "$organisation_id", last: { $max: "$last_connection" } } },
    ])
    .toArray();
  const lastByOrganisation = new Map(connexions.map((row) => [row._id.toString(), row.last]));

  const result = new Map<string, Date>();
  for (const organisation of organisations) {
    const { organisme_id: organismeId, derniere_activite: derniereActivite } = organisation as {
      organisme_id?: string;
      derniere_activite?: Date | null;
    };
    const last = derniereActivite ?? lastByOrganisation.get(organisation._id.toString());
    if (!organismeId || !last) continue;
    const current = result.get(organismeId);
    if (!current || last > current) result.set(organismeId, last);
  }
  return result;
};

const compareNullable = <T>(a: T | null, b: T | null, compare: (x: T, y: T) => number, direction: number) => {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  return compare(a, b) * direction;
};

const compareText = (a: string, b: string) => a.localeCompare(b, "fr", { sensitivity: "base" });

const ETABLISSEMENT_COMPARATORS: Record<
  CfaEtablissementsSortBy,
  (a: ICfaEtablissement, b: ICfaEtablissement, direction: number) => number
> = {
  nom: (a, b, direction) => compareNullable(a.nom, b.nom, compareText, direction),
  localisation: (a, b, direction) =>
    compareNullable(a.adresse?.commune || null, b.adresse?.commune || null, compareText, direction),
  compte: (a, b, direction) => (Number(a.has_account) - Number(b.has_account)) * direction,
  collaborations: (a, b, direction) => (a.nb_collaborations - b.nb_collaborations) * direction,
  activite: (a, b, direction) =>
    compareNullable(a.derniere_activite, b.derniere_activite, (x, y) => x.getTime() - y.getTime(), direction),
};

/** Établissements du territoire filtrés et triés ; les colonnes calculées (collaborations, activité) imposent un tri en mémoire. */
export async function listCfaEtablissements({
  regions,
  departements,
  search,
  natures,
  utilisateur,
  qualiopi,
  collabActive,
  sortBy,
  sortOrder,
}: CfaEtablissementsFilters): Promise<ICfaEtablissement[]> {
  const filters: Document[] = [buildCfaTerritoireMatch({ regions, departements }), buildCfaActifMatch()];
  if (natures?.length) filters.push(buildOrganismeNatureFilter(natures));
  if (utilisateur !== undefined) filters.push({ has_account: utilisateur ? true : { $ne: true } });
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
          has_account: 1,
          is_allowed_collab: 1,
          collab_suspended_at: 1,
          "adresse.code_postal": 1,
          "adresse.commune": 1,
          "adresse.complete": 1,
          "adresse.departement": 1,
        },
      }
    )
    .toArray();
  const organismeIds = organismes.map((organisme) => organisme._id);

  const [collaborations, connexions] = await Promise.all([
    fetchCollaborationsByOrgId(organismeIds, new Date(), null),
    fetchDerniereActiviteByOrgId(organismeIds),
  ]);

  const rows: ICfaEtablissement[] = organismes.map((organisme) => {
    const id = organisme._id.toString();
    return {
      id,
      nom: (organisme.enseigne || organisme.raison_sociale)?.trim() || null,
      uai: organisme.uai ?? null,
      siret: organisme.siret,
      nature: organisme.nature ?? null,
      qualiopi: organisme.qualiopi ?? null,
      departement: organisme.adresse?.departement ?? null,
      adresse: organisme.adresse
        ? {
            code_postal: organisme.adresse.code_postal,
            commune: organisme.adresse.commune,
            complete: organisme.adresse.complete,
          }
        : null,
      has_account: organisme.has_account === true,
      collab_active: organisme.is_allowed_collab === true && !organisme.collab_suspended_at,
      nb_collaborations: collaborations.get(id)?.nb ?? 0,
      derniere_activite: connexions.get(id) ?? null,
    };
  });

  const direction = sortOrder === "asc" ? 1 : -1;
  const compare = ETABLISSEMENT_COMPARATORS[sortBy];
  return rows
    .filter((row) => collabActive === undefined || row.nb_collaborations > 0 === collabActive)
    .sort((a, b) => compare(a, b, direction) || ETABLISSEMENT_COMPARATORS.nom(a, b, 1));
}

export async function exportCfaEtablissements(filters: CfaEtablissementsFilters): Promise<ICfaEtablissementExport[]> {
  const rows = await listCfaEtablissements(filters);
  const eligibles = rows.length ? await findEligibleOrganismes(rows.map((row) => new ObjectId(row.id))) : [];
  const compatibles = new Set(eligibles.map((organisme) => organisme._id.toString()));
  return rows.map((row) => ({ ...row, compatible_collab: compatibles.has(row.id) }));
}
