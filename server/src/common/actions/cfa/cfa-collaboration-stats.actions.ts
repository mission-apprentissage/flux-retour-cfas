import type { ObjectId } from "bson";
import { SITUATION_ENUM } from "shared/models/data/missionLocaleEffectif.model";
import type { CfaInjoignablesSortBy, ICfaInjoignablesRow, ICfaNpsStats } from "shared/models/data/nationalStats.model";
import { compareText } from "shared/utils/stringUtils";

import { buildDossierEnvoyeMatch } from "@/common/actions/admin/collaborations/collaboration-stats.actions";
import { sommerPurgesPar } from "@/common/actions/mission-locale/mission-locale-purges-stats.actions";
import { missionLocaleEffectifsDb, organismesDb } from "@/common/model/collections";

import { buildCfaTerritoireMatch, type CfaTerritoire } from "./cfa-stats.actions";

export const SEUIL_TAUX_INJOIGNABLES = 25;
export const MIN_DOSSIERS_TRAITES_INJOIGNABLES = 4;

const INJOIGNABLE_SITUATIONS = [SITUATION_ENUM.INJOIGNABLE_APRES_RELANCES, SITUATION_ENUM.COORDONNEES_INCORRECT];

const findTerritoireOrganismes = (territoire: CfaTerritoire) =>
  organismesDb()
    .find(buildCfaTerritoireMatch(territoire), {
      projection: { _id: 1, enseigne: 1, raison_sociale: 1, uai: 1, siret: 1, adresse: 1 },
    })
    .toArray();

/** Note moyenne (0 à 5) donnée par les CFA à la fin du formulaire de collaboration (« facilité du formulaire »). */
export async function getCfaNpsStats(territoire: CfaTerritoire): Promise<ICfaNpsStats> {
  const organismeIds = (await findTerritoireOrganismes(territoire)).map((organisme) => organisme._id);
  return getNpsStatsForOrganismes(organismeIds);
}

export async function getNpsStatsForOrganismes(organismeIds: ObjectId[]): Promise<ICfaNpsStats> {
  if (organismeIds.length === 0) return { note_moyenne: null, total_reponses: 0, utilisateurs: 0, cfa: 0 };

  const [[result], purges] = await Promise.all([
    missionLocaleEffectifsDb()
      .aggregate<{ total: number; somme: number; utilisateurs: unknown[]; cfa: unknown[] }>([
        {
          $match: {
            ...buildDossierEnvoyeMatch(new Date(), organismeIds, null),
            "organisme_data.form_feedback.note": { $type: "number" },
          },
        },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            somme: { $sum: "$organisme_data.form_feedback.note" },
            utilisateurs: { $addToSet: "$organisme_data.acc_conjoint_by" },
            cfa: { $addToSet: "$effectif_snapshot.organisme_id" },
          },
        },
      ])
      .toArray(),
    sommerPurgesPar("collab", "organisme_id", { organismeIds }),
  ]);

  const cfaPurges = [...purges].filter(([, { compteurs }]) => compteurs.nps_reponses > 0);
  const total =
    (result?.total ?? 0) + cfaPurges.reduce((somme, [, { compteurs }]) => somme + compteurs.nps_reponses, 0);
  if (!total) return { note_moyenne: null, total_reponses: 0, utilisateurs: 0, cfa: 0 };
  const somme = (result?.somme ?? 0) + cfaPurges.reduce((acc, [, { compteurs }]) => acc + compteurs.nps_somme, 0);

  return {
    note_moyenne: Math.round((somme / total) * 10) / 10,
    total_reponses: total,
    utilisateurs: (result?.utilisateurs ?? []).filter(Boolean).length,
    cfa: new Set([...(result?.cfa ?? []).map(String), ...cfaPurges.map(([id]) => id)]).size,
  };
}

const compareTextNullable = (a: string | null | undefined, b: string | null | undefined) => {
  if (!a || !b) return a === b ? 0 : a ? -1 : 1;
  return compareText(a, b);
};

const INJOIGNABLES_COMPARATORS: Record<
  CfaInjoignablesSortBy,
  (a: ICfaInjoignablesRow, b: ICfaInjoignablesRow) => number
> = {
  nom: (a, b) => compareTextNullable(a.nom, b.nom),
  localisation: (a, b) => compareTextNullable(a.adresse?.commune, b.adresse?.commune),
  taux: (a, b) => a.taux - b.taux,
};

/** CFA du territoire dont plus de 25 % des dossiers traités par la ML, hors « à recontacter », finissent injoignables. */
export async function listCfaInjoignables(
  territoire: CfaTerritoire,
  { sort_by, sort_order }: { sort_by: CfaInjoignablesSortBy; sort_order: "asc" | "desc" }
): Promise<ICfaInjoignablesRow[]> {
  const organismes = await findTerritoireOrganismes(territoire);
  if (organismes.length === 0) return [];

  const counts = await missionLocaleEffectifsDb()
    .aggregate<{ _id: ObjectId; traites: number; injoignables: number }>([
      {
        $match: {
          ...buildDossierEnvoyeMatch(
            new Date(),
            organismes.map((organisme) => organisme._id),
            null
          ),
          situation: { $nin: [null, SITUATION_ENUM.CONTACTE_SANS_RETOUR] },
        },
      },
      {
        $group: {
          _id: "$effectif_snapshot.organisme_id",
          traites: { $sum: 1 },
          injoignables: { $sum: { $cond: [{ $in: ["$situation", INJOIGNABLE_SITUATIONS] }, 1, 0] } },
        },
      },
      { $match: { traites: { $gte: MIN_DOSSIERS_TRAITES_INJOIGNABLES } } },
    ])
    .toArray();

  const organismesById = new Map(organismes.map((organisme) => [organisme._id.toString(), organisme]));
  const rows = counts.flatMap((count): ICfaInjoignablesRow[] => {
    const taux = Math.round((count.injoignables / count.traites) * 100);
    const organisme = organismesById.get(count._id.toString());
    if (!organisme || count.injoignables * 100 <= count.traites * SEUIL_TAUX_INJOIGNABLES) return [];
    return [
      {
        organisme_id: count._id.toString(),
        nom: (organisme.enseigne || organisme.raison_sociale)?.trim() || null,
        uai: organisme.uai ?? null,
        siret: organisme.siret,
        adresse: organisme.adresse
          ? {
              code_postal: organisme.adresse.code_postal,
              commune: organisme.adresse.commune,
              complete: organisme.adresse.complete,
            }
          : null,
        traites: count.traites,
        injoignables: count.injoignables,
        taux,
      },
    ];
  });

  const direction = sort_order === "asc" ? 1 : -1;
  return rows.sort((a, b) => INJOIGNABLES_COMPARATORS[sort_by](a, b) * direction || compareTextNullable(a.nom, b.nom));
}
