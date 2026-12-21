import { Collection, Filter, MongoWriteConcernError, ObjectId } from "mongodb";
import { STATUT_APPRENANT } from "shared/constants";
import { estAnneeScolaireActive } from "shared/utils/anneeScolaire";

import logger from "@/common/logger";
import {
  franceTravailEffectifsDb,
  missionLocaleEffectifsDb,
  missionLocaleEffectifsLogDb,
} from "@/common/model/collections";
import { sleep } from "@/common/utils/asyncUtils";
import { getDateLimiteConservation } from "@/common/utils/conservationUtils";

import {
  calculerContributions,
  type DossierMlACompter,
  ecrireContributions,
  nombreDeDossiersComptes,
  retirerRestants,
} from "./compteurs-dossiers-ml";
import {
  executerPurgeDossiersMlMasques,
  FILTRE_LOG_NON_VIDE,
  type ResultatPurgeDossiersMasques,
} from "./purge-ml-dossiers-masques";
import { ventiler, type Ventilation } from "./ventilation";

const TAILLE_LOT = 1000;
const PAUSE_MS = 200;
const VERIFICATIONS_AVANT_SUPPRESSION = 3;
const WRITE_CONCERN = { w: "majority", wtimeoutMS: 30_000 } as const;
const WRITE_CONCERN_APRES_SUPPRESSION = { w: "majority" } as const;

type DossierSuivi = {
  _id: ObjectId;
  mission_locale_id?: ObjectId;
  created_at?: Date | null;
  soft_deleted?: boolean | null;
  organisme_data?: { acc_conjoint_at?: Date | null } | null;
  effectif_snapshot?: { annee_scolaire?: string | null; source?: string | null } | null;
};

type Contexte = { dryRun: boolean; maintenant: Date; dejaComptes?: Set<string> };

type Lies = {
  compter: (ids: ObjectId[]) => Promise<number>;
  supprimer: (ids: ObjectId[]) => Promise<number>;
};

type GardeSuivi = (ids: ObjectId[]) => Promise<Set<string>>;

export type ResultatPurgeSuivi = {
  supprimes: number;
  gardesAnneeActive: number;
  gardesSuiviRecent: number;
  liesSupprimes: number;
  parAnnee: Ventilation;
};

export type ResultatPurgeDossiersSuivi = {
  dryRun: boolean;
  limite: Date;
  logsOrphelinsSupprimes: number;
  dossiersMasques: ResultatPurgeDossiersMasques;
  missionLocale: ResultatPurgeSuivi & { comptes: number };
  franceTravail: ResultatPurgeSuivi;
};

const filtreDossierMlAncien = (limite: Date) =>
  ({
    date_rupture: { $not: { $gte: limite } },
    "cfa_rupture_declaration.date_rupture": { $not: { $gte: limite } },
    date_derniere_action_ml: { $not: { $gte: limite } },
    date_traitement: { $not: { $gte: limite } },
    date_dernier_passage_a_recontacter: { $not: { $gte: limite } },
    souhaite_rdv_at: { $not: { $gte: limite } },
    whatsapp_callback_requested_at: { $not: { $gte: limite } },
    $nor: [{ "current_status.value": STATUT_APPRENANT.RUPTURANT, "current_status.date": { $gte: limite } }],
    $or: [
      { date_rupture: { $lt: limite } },
      { "cfa_rupture_declaration.date_rupture": { $lt: limite } },
      { "current_status.value": STATUT_APPRENANT.RUPTURANT, "current_status.date": { $lt: limite } },
      { created_at: { $lt: limite } },
    ],
  }) as unknown as Filter<DossierSuivi>;

const LOGS_ML: Lies = {
  compter: (ids) => missionLocaleEffectifsLogDb().countDocuments({ mission_locale_effectif_id: { $in: ids } }),
  supprimer: async (ids) =>
    (
      await missionLocaleEffectifsLogDb().deleteMany(
        { mission_locale_effectif_id: { $in: ids } },
        { writeConcern: WRITE_CONCERN_APRES_SUPPRESSION }
      )
    ).deletedCount,
};

const avecLogRecent =
  (limite: Date): GardeSuivi =>
  async (ids) =>
    new Set(
      (
        await missionLocaleEffectifsLogDb().distinct("mission_locale_effectif_id", {
          mission_locale_effectif_id: { $in: ids },
          created_at: { $gte: limite },
          ...FILTRE_LOG_NON_VIDE,
        })
      ).map(String)
    );

const supprimerLogsOrphelins = async (dryRun: boolean): Promise<number> => {
  const orphelins = await missionLocaleEffectifsLogDb()
    .aggregate<{ _id: ObjectId }>([
      {
        $lookup: {
          from: missionLocaleEffectifsDb().collectionName,
          localField: "mission_locale_effectif_id",
          foreignField: "_id",
          pipeline: [{ $project: { _id: 1 } }],
          as: "dossier",
        },
      },
      { $match: { dossier: { $size: 0 } } },
      { $project: { _id: 1 } },
    ])
    .toArray();
  if (dryRun || orphelins.length === 0) return orphelins.length;
  let supprimes = 0;
  for (let debut = 0; debut < orphelins.length; debut += TAILLE_LOT) {
    const ids = orphelins.slice(debut, debut + TAILLE_LOT).map(({ _id }) => _id);
    supprimes += (
      await missionLocaleEffectifsLogDb().deleteMany({ _id: { $in: ids } }, { writeConcern: WRITE_CONCERN })
    ).deletedCount;
  }
  return supprimes;
};

const aCompter = (dossiers: DossierSuivi[]): DossierMlACompter[] =>
  dossiers.filter((dossier): dossier is DossierMlACompter & DossierSuivi => !!dossier.mission_locale_id);

const purgerParLots = async (
  collection: Collection<DossierSuivi>,
  filtre: Filter<DossierSuivi>,
  { dryRun, maintenant, dejaComptes }: Contexte,
  { lies, compteurs = false, gardeSuivi }: { lies?: Lies; compteurs?: boolean; gardeSuivi?: GardeSuivi } = {}
): Promise<{ resultat: ResultatPurgeSuivi; comptes: number }> => {
  const resultat: ResultatPurgeSuivi = {
    supprimes: 0,
    gardesAnneeActive: 0,
    gardesSuiviRecent: 0,
    liesSupprimes: 0,
    parAnnee: {},
  };
  let comptes = 0;
  let lot: DossierSuivi[] = [];

  const compterSupprimes = (dossiers: DossierSuivi[]) => {
    resultat.supprimes += dossiers.length;
    for (const dossier of dossiers) {
      ventiler(resultat.parAnnee, dossier.effectif_snapshot?.annee_scolaire, dossier.effectif_snapshot?.source);
    }
  };

  const traiterLot = async () => {
    const candidats = lot.filter(({ _id }) => !dejaComptes?.has(_id.toString()));
    lot = [];
    const suiviRecent = gardeSuivi && candidats.length > 0 ? await gardeSuivi(candidats.map(({ _id }) => _id)) : null;
    let aSupprimer: DossierSuivi[] = [];
    for (const dossier of candidats) {
      if (estAnneeScolaireActive(dossier.effectif_snapshot?.annee_scolaire ?? "", maintenant)) {
        resultat.gardesAnneeActive++;
      } else if (suiviRecent?.has(dossier._id.toString())) {
        resultat.gardesSuiviRecent++;
      } else {
        aSupprimer.push(dossier);
      }
    }
    if (aSupprimer.length === 0) return;

    let comptables = compteurs ? aCompter(aSupprimer) : [];
    let contributions = comptables.length > 0 ? await calculerContributions(comptables) : null;

    if (dryRun) {
      compterSupprimes(aSupprimer);
      comptes += contributions ? nombreDeDossiersComptes(contributions) : 0;
      resultat.liesSupprimes += lies ? await lies.compter(aSupprimer.map(({ _id }) => _id)) : 0;
      return;
    }

    for (let verification = 0; contributions && verification < VERIFICATIONS_AVANT_SUPPRESSION; verification++) {
      const toujoursPurgeables = await collection
        .find({ ...filtre, _id: { $in: aSupprimer.map(({ _id }) => _id) } }, { projection: { _id: 1 } })
        .toArray();
      if (toujoursPurgeables.length === aSupprimer.length) break;
      const idsPurgeables = new Set(toujoursPurgeables.map(({ _id }) => _id.toString()));
      aSupprimer = aSupprimer.filter(({ _id }) => idsPurgeables.has(_id.toString()));
      comptables = aCompter(aSupprimer);
      contributions = comptables.length > 0 ? await calculerContributions(comptables) : null;
    }
    if (aSupprimer.length === 0) return;
    const ids = aSupprimer.map(({ _id }) => _id);

    let supprimes: DossierSuivi[] = [];
    let retard: MongoWriteConcernError | null = null;
    try {
      try {
        await collection.deleteMany({ ...filtre, _id: { $in: ids } }, { writeConcern: WRITE_CONCERN });
      } catch (error) {
        if (!(error instanceof MongoWriteConcernError)) throw error;
        retard = error;
      }
      const restants = await collection.find({ _id: { $in: ids } }, { projection: { _id: 1 } }).toArray();
      const idsRestants = new Set(restants.map(({ _id }) => _id.toString()));
      supprimes = aSupprimer.filter(({ _id }) => !idsRestants.has(_id.toString()));
      if (lies && supprimes.length > 0) {
        resultat.liesSupprimes += await lies.supprimer(supprimes.map(({ _id }) => _id));
      }
      if (contributions) {
        const comptablesRestants = comptables.filter(({ _id }) => idsRestants.has(_id.toString()));
        if (comptablesRestants.length > 0) {
          logger.warn(
            { restants: comptablesRestants.length },
            "Purge des dossiers de suivi : dossiers modifiés pendant le lot, retirés des compteurs"
          );
          await retirerRestants(contributions, comptablesRestants);
        }
        await ecrireContributions(contributions, WRITE_CONCERN_APRES_SUPPRESSION);
        comptes += nombreDeDossiersComptes(contributions);
      }
    } catch (error) {
      logger.error(
        { err: error, candidats: ids.length, supprimes: supprimes.length, ids: ids.map(String) },
        "Purge des dossiers de suivi : lot interrompu, ses compteurs peuvent manquer"
      );
      throw error;
    }
    compterSupprimes(supprimes);
    if (retard) throw retard;
    if (supprimes.length > 0) await sleep(PAUSE_MS);
  };

  const curseur = collection.find(filtre, {
    projection: {
      _id: 1,
      "effectif_snapshot.annee_scolaire": 1,
      "effectif_snapshot.source": 1,
      ...(compteurs
        ? { mission_locale_id: 1, created_at: 1, soft_deleted: 1, "organisme_data.acc_conjoint_at": 1 }
        : {}),
    },
    ...(compteurs ? { sort: { mission_locale_id: 1 } } : {}),
    batchSize: TAILLE_LOT,
  });
  for await (const dossier of curseur) {
    lot.push(dossier);
    if (lot.length >= TAILLE_LOT) await traiterLot();
  }
  if (lot.length > 0) await traiterLot();

  return { resultat, comptes };
};

export const purgerDossiersSuivi = async ({
  dryRun = false,
  maintenant = new Date(),
}: { dryRun?: boolean; maintenant?: Date } = {}): Promise<ResultatPurgeDossiersSuivi> => {
  const limite = getDateLimiteConservation(maintenant);
  if (limite.getTime() >= Date.now()) {
    throw new Error(`Purge des dossiers de suivi annulée : date limite ${limite.toISOString()} dans le futur`);
  }
  const contexte: Contexte = { dryRun, maintenant };

  const logsOrphelinsSupprimes = await supprimerLogsOrphelins(dryRun);
  const { resultat: dossiersMasques, idsSupprimes } = await executerPurgeDossiersMlMasques({ dryRun, maintenant });
  const passeMl = await purgerParLots(
    missionLocaleEffectifsDb() as unknown as Collection<DossierSuivi>,
    filtreDossierMlAncien(limite),
    { ...contexte, dejaComptes: dryRun ? idsSupprimes : undefined },
    { lies: LOGS_ML, compteurs: true, gardeSuivi: avecLogRecent(limite) }
  );
  const missionLocale = { ...passeMl.resultat, comptes: passeMl.comptes };
  const { resultat: franceTravail } = await purgerParLots(
    franceTravailEffectifsDb() as unknown as Collection<DossierSuivi>,
    { created_at: { $lt: limite } } as Filter<DossierSuivi>,
    contexte
  );

  const resultat: ResultatPurgeDossiersSuivi = {
    dryRun,
    limite,
    logsOrphelinsSupprimes,
    dossiersMasques,
    missionLocale,
    franceTravail,
  };
  logger.info(resultat, dryRun ? "Purge des dossiers de suivi simulée" : "Purge des dossiers de suivi terminée");
  return resultat;
};
