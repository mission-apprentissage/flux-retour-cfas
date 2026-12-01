import type { ObjectId } from "bson";
import { STATUT_PRESENCE_REFERENTIEL } from "shared/constants/organisme";

import type { Territoire } from "@/common/actions/mission-locale/mission-locale-stats.helpers";
import { organisationsDb, usersMigrationDb } from "@/common/model/collections";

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
