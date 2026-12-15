import * as Boom from "@hapi/boom";
import { ObjectId } from "bson";
import { IOrganisationMissionLocale } from "shared/models";

import {
  missionLocaleEffectifsDb,
  missionLocaleEffectifsLogDb,
  organisationsDb,
  usersMigrationDb,
} from "@/common/model/collections";
import {
  updateEffectifMissionLocaleSnapshotAtMLActivation,
  updateEffectifMissionLocaleSnapshotAtOrganismeActivation,
} from "@/jobs/hydrate/mission-locale/hydrate-mission-locale";

import {
  moisParis,
  retirerMasquesALActivation,
  sommerPurges,
} from "../../mission-locale/mission-locale-purges-stats.actions";
import { createOrUpdateMissionLocaleStats } from "../../mission-locale/mission-locale-stats.actions";
import { getMissionLocaleStat } from "../../mission-locale/mission-locale.actions";
import { getOrganisationOrganismeByOrganismeId } from "../../organisations.actions";

/**
 * Une Mission Locale est considérée comme active dès qu'elle a été activée
 * explicitement (`activated_at`) OU qu'un de ses agents dispose d'un compte
 * confirmé. Les ML dont un compte a été confirmé sur invitation avant que
 * l'invitation ne pose `activated_at` restent actives sans date.
 */
export const isMissionLocaleActivated = async (missionLocaleId: ObjectId): Promise<boolean> => {
  const ml = await organisationsDb().findOne({ type: "MISSION_LOCALE", _id: missionLocaleId });
  if (!ml) return false;
  if ((ml as { activated_at?: Date | null }).activated_at) return true;

  const confirmed = await usersMigrationDb().findOne({
    organisation_id: missionLocaleId,
    account_status: "CONFIRMED",
  });
  return Boolean(confirmed);
};

export const activateMissionLocaleAtAdminValidation = async (missionLocaleId: ObjectId, date: Date) => {
  const ml = await organisationsDb().findOne({
    type: "MISSION_LOCALE",
    _id: missionLocaleId,
    activated_at: { $exists: false },
  });

  if (!ml) {
    return;
  }

  await activateMissionLocale(missionLocaleId, date);
};

export const activateMissionLocale = async (missionLocaleId: ObjectId, date: Date) => {
  await organisationsDb().updateOne(
    { _id: new ObjectId(missionLocaleId) },
    {
      $set: {
        activated_at: date,
      },
    }
  );

  await updateEffectifMissionLocaleSnapshotAtMLActivation(missionLocaleId);
  await updateMissionLocaleEffectifComputedML(date, new ObjectId(missionLocaleId));
  await retirerMasquesALActivation(new ObjectId(missionLocaleId));
  await createOrUpdateMissionLocaleStats(new ObjectId(missionLocaleId));
};

export const getAllMlFromOrganisations = async (): Promise<Array<IOrganisationMissionLocale>> => {
  const mls = await organisationsDb()
    .find({
      type: "MISSION_LOCALE",
    })
    .toArray();

  return mls as Array<IOrganisationMissionLocale>;
};

export const activateOrganisme = async (date: Date, organisme_id: ObjectId) => {
  const organisation = await getOrganisationOrganismeByOrganismeId(organisme_id);

  if (!organisation) {
    throw Boom.notFound(`No organisation found for id: ${organisme_id}`);
  }

  await organisationsDb().updateOne(
    { _id: organisation._id, type: "ORGANISME_FORMATION" },
    {
      $set: {
        ml_beta_activated_at: date,
      },
    }
  );
  await updateEffectifMissionLocaleSnapshotAtOrganismeActivation(organisme_id);
  await updateMissionLocaleEffectifComputedOrganisme(date, organisme_id);
  return organisation;
};

export const updateMissionLocaleEffectifComputedOrganisme = (date: Date, organismeId: ObjectId) => {
  return missionLocaleEffectifsDb().updateMany(
    { "effectif_snapshot.organisme_id": organismeId },
    {
      $set: {
        "computed.organisme.ml_beta_activated_at": date,
      },
    }
  );
};

/**
 * Dénormalise l'appartenance au flux de collaboration sur les dossiers déjà créés.
 * Sans ça, activer un organisme ne rend visibles côté ML que ses futurs dossiers.
 */
export const updateMissionLocaleEffectifComputedCollab = (organismeId: ObjectId, isAllowedCollab: boolean) => {
  return missionLocaleEffectifsDb().updateMany(
    { "effectif_snapshot.organisme_id": organismeId },
    {
      $set: {
        "computed.organisme.is_allowed_collab": isAllowedCollab,
      },
    }
  );
};

export const updateMissionLocaleEffectifComputedActivation = (
  organismeId: ObjectId,
  { isAllowedCollab, mlBetaActivatedAt }: { isAllowedCollab: boolean; mlBetaActivatedAt: Date | null }
) => {
  return missionLocaleEffectifsDb().updateMany(
    { "effectif_snapshot.organisme_id": organismeId },
    {
      $set: {
        "computed.organisme.is_allowed_collab": isAllowedCollab,
        "computed.organisme.ml_beta_activated_at": mlBetaActivatedAt,
      },
    }
  );
};

export const updateMissionLocaleEffectifComputedML = (date: Date, missionLocaleId: ObjectId) => {
  return missionLocaleEffectifsDb().updateMany(
    { mission_locale_id: missionLocaleId },
    {
      $set: {
        "computed.mission_locale.activated_at": date,
      },
    }
  );
};

export interface IMissionLocaleMember {
  _id: ObjectId;
  civility: string;
  nom: string;
  prenom: string;
  telephone: string;
  email: string;
  last_traitement_at: Date | null;
  confirmed_at: Date | null;
}

export interface IMissionLocaleDetail {
  ml: IOrganisationMissionLocale;
  activated_at: Date | null;
  is_active: boolean;
  has_cfa_collaboration: boolean;
  traites_count: number;
}

export const getMissionLocaleMembers = async (missionLocaleId: ObjectId): Promise<IMissionLocaleMember[]> => {
  const users = await usersMigrationDb()
    .find({
      organisation_id: missionLocaleId,
      account_status: "CONFIRMED",
    })
    .toArray();

  if (users.length === 0) return [];

  const mlEffectifIds = await missionLocaleEffectifsDb().distinct("_id", { mission_locale_id: missionLocaleId });

  const lastLogs = await missionLocaleEffectifsLogDb()
    .aggregate<{ _id: ObjectId; last: Date }>([
      {
        $match: {
          mission_locale_effectif_id: { $in: mlEffectifIds },
          created_by: { $in: users.map((user) => user._id) },
        },
      },
      { $group: { _id: "$created_by", last: { $max: "$created_at" } } },
    ])
    .toArray();
  const lastByUser = new Map(lastLogs.map((log) => [log._id.toString(), log.last]));

  return users.map((user) => ({
    _id: user._id,
    civility: user.civility || "",
    nom: user.nom || "",
    prenom: user.prenom || "",
    telephone: user.telephone || "",
    email: user.email || "",
    last_traitement_at: lastByUser.get(user._id.toString()) ?? null,
    confirmed_at: user.confirmed_at ?? user.created_at ?? null,
  }));
};

export const getMissionLocaleDetail = async (missionLocaleId: ObjectId): Promise<IMissionLocaleDetail> => {
  const ml = (await organisationsDb().findOne({
    _id: missionLocaleId,
    type: "MISSION_LOCALE",
  })) as IOrganisationMissionLocale | null;

  if (!ml) {
    throw new Error(`Mission Locale not found: ${missionLocaleId}`);
  }

  const now = new Date();
  const [collaborationsVivantes, collaborationsPurgees, stats] = await Promise.all([
    missionLocaleEffectifsDb().countDocuments(
      {
        mission_locale_id: missionLocaleId,
        "organisme_data.acc_conjoint": true,
        "organisme_data.acc_conjoint_at": { $lte: now },
        soft_deleted: { $ne: true },
      },
      { limit: 1 }
    ),
    sommerPurges("collab", { missionLocaleIds: [missionLocaleId] }, { jusqua: moisParis(now) }),
    getMissionLocaleStat(ml),
  ]);

  return {
    ml,
    activated_at: ml.activated_at || null,
    is_active: !!ml.activated_at,
    has_cfa_collaboration: collaborationsVivantes > 0 || collaborationsPurgees.envoyes > 0,
    traites_count: stats.traite,
  };
};
