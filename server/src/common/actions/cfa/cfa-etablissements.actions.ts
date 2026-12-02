import type { Document } from "mongodb";
import { WEBINAIRE_MODELES, type WebinaireModele } from "shared/constants/webinaires";
import type {
  CfaEligibilite,
  CfaEtablissementsSortBy,
  CfaListe,
  ICfaEtablissement,
} from "shared/models/data/nationalStats.model";

import {
  classifyCfa,
  type ICfaClassification,
  loadCfaSegmentationFacts,
} from "@/common/actions/cfa/cfa-segmentation.actions";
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
  /** Modèle de webinaire : seuls les CFA qui en relèvent sont retenus. */
  modele?: WebinaireModele;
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

type CfaChargement = CfaTerritoire & { search?: string; natures?: string[]; qualiopi?: boolean };

interface EtablissementClasse {
  row: ICfaEtablissement;
  /** `null` quand aucun fait n'a pu être chargé pour le CFA. */
  classification: ICfaClassification | null;
}

/** Établissements du territoire (filtres de recherche, de nature et de Qualiopi), avec leur classification. */
async function chargerEtablissements({
  regions,
  departements,
  search,
  natures,
  qualiopi,
}: CfaChargement): Promise<EtablissementClasse[]> {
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

  return organismes.map((organisme) => {
    const id = organisme._id.toString();
    const fact = facts.get(id);
    const classification = fact ? classifyCfa(fact, now) : null;
    return {
      classification,
      row: {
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
        eligible_collab: classification?.eligibilite ?? "non",
        compte_tba: !!classification && (classification.connecte || classification.aCollabore),
        collab_active: organisme.is_allowed_collab === true && !organisme.collab_suspended_at,
        nb_collaborations: fact?.nbCollaborations ?? 0,
        derniere_activite: connexions.get(id) ?? null,
      },
    };
  });
}

/**
 * Établissements du territoire filtrés et triés. L'éligibilité, le compte TBA et les collaborations sont calculés
 * pour chaque CFA : les filtres et tris dessus se font en mémoire. Les CFA sans activité arrivent toujours en dernier.
 */
export async function listCfaEtablissements({
  utilisateur,
  collabActive,
  liste,
  modele,
  sortBy,
  sortOrder,
  ...chargement
}: CfaEtablissementsFilters): Promise<ICfaEtablissement[]> {
  const direction = sortOrder === "asc" ? 1 : -1;
  const compare = ETABLISSEMENT_COMPARATORS[sortBy];
  return (await chargerEtablissements(chargement))
    .filter(({ classification }) => !liste || classification?.listes[liste])
    .filter(({ classification }) => !modele || classification?.modeles[modele])
    .map(({ row }) => row)
    .filter((row) => utilisateur === undefined || row.compte_tba === utilisateur)
    .filter((row) => collabActive === undefined || row.nb_collaborations > 0 === collabActive)
    .sort((a, b) => compare(a, b, direction) || ETABLISSEMENT_COMPARATORS.nom(a, b, 1));
}

/** Nombre de CFA du territoire qui relèvent de chaque modèle de webinaire, parmi ceux que `retenir` accepte. */
export async function compterCfaParModele(
  territoire: CfaTerritoire,
  retenir: (row: ICfaEtablissement) => boolean
): Promise<Record<WebinaireModele, number>> {
  const compteurs = Object.fromEntries(WEBINAIRE_MODELES.map((modele) => [modele, 0])) as Record<
    WebinaireModele,
    number
  >;
  for (const { row, classification } of await chargerEtablissements(territoire)) {
    if (!classification || !retenir(row)) continue;
    for (const modele of WEBINAIRE_MODELES) {
      if (classification.modeles[modele]) compteurs[modele] += 1;
    }
  }
  return compteurs;
}
