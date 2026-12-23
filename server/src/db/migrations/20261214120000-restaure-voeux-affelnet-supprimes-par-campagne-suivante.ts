import { Db } from "mongodb";

import logger from "@/common/logger";

const DEFAULT_BATCH_SIZE = 10_000;
const WRITE_CONCERN = { w: "majority", wtimeoutMS: 60_000 } as const;

const SUPPRIMES_PAR_CAMPAGNE_SUIVANTE = {
  deleted_at: { $type: "date" },
  annee_scolaire_rentree: { $regex: /^\d{4}$/ },
  $expr: { $gt: [{ $year: "$deleted_at" }, { $toInt: "$annee_scolaire_rentree" }] },
};

export const restaurerVoeuxSupprimesParCampagneSuivante = async (db: Db, batchSize = DEFAULT_BATCH_SIZE) => {
  const voeux = db.collection("voeuxAffelnet");

  let restaures = 0;
  for (;;) {
    const page = await voeux
      .find(SUPPRIMES_PAR_CAMPAGNE_SUIVANTE, { projection: { _id: 1 } })
      .limit(batchSize)
      .toArray();
    if (page.length === 0) break;

    const { modifiedCount } = await voeux.updateMany(
      { ...SUPPRIMES_PAR_CAMPAGNE_SUIVANTE, _id: { $in: page.map(({ _id }) => _id) } },
      { $unset: { deleted_at: "" } },
      { writeConcern: WRITE_CONCERN }
    );
    if (modifiedCount === 0) break;
    restaures += modifiedCount;
  }

  logger.info({ restaures }, "[Migration] Vœux Affelnet supprimés par l'import d'une campagne suivante restaurés");
};

export const up = async (db: Db) => {
  await restaurerVoeuxSupprimesParCampagneSuivante(db);
};
