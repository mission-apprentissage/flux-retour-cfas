import { ObjectId } from "bson";
import { Document } from "mongodb";
import { getAcademieById } from "shared/constants";
import { escapeRegex } from "shared/utils";

import logger from "@/common/logger";
import { effectifsDb, effectifsDECADb, voeuxAffelnetDb } from "@/common/model/collections";
import { createErrorAggregator } from "@/common/utils/errorAggregator";

const lierVoeuxAuxEffectifs = async (
  trouverEffectif: (filter: Document) => Promise<{ _id: ObjectId } | null>,
  champ: "effectif_id" | "effectif_deca_id",
  anneeScolaireRentree?: string
) => {
  let foundCount = 0;

  const baseFilter = {
    deleted_at: null,
    ...(anneeScolaireRentree ? { annee_scolaire_rentree: anneeScolaireRentree } : {}),
  };

  const cursor = voeuxAffelnetDb().find(baseFilter);
  const totalFound = await voeuxAffelnetDb().countDocuments(baseFilter);

  while (await cursor.hasNext()) {
    const voeux = await cursor.next();
    const computedAnneeScolaire = [
      `${voeux?.annee_scolaire_rentree}-${voeux?.annee_scolaire_rentree}`,
      `${voeux?.annee_scolaire_rentree}-${Number(voeux?.annee_scolaire_rentree) + 1}`,
    ];

    if (voeux?.raw.nom && voeux?.raw.prenom_1 && voeux.organisme_formateur_id) {
      const filter = {
        "apprenant.nom": { $regex: `^${escapeRegex(voeux.raw.nom)}$`, $options: "i" }, // case insensitive search
        "apprenant.prenom": { $regex: `^${escapeRegex(voeux.raw.prenom_1)}$`, $options: "i" }, // quid des autres prenoms ?
        organisme_id: voeux.organisme_formateur_id,
        annee_scolaire: {
          $in: computedAnneeScolaire,
        },
      };

      const effectif = await trouverEffectif(filter);

      if (effectif) {
        foundCount++;
        await voeuxAffelnetDb().updateOne({ _id: voeux?._id }, { $set: { [champ]: effectif._id } });
      }
    }
  }
  logger.info(` ${foundCount} voeux trouvés sur un total de ${totalFound} voeux`);
};

export const hydrateVoeuxEffectifsRelations = (anneeScolaireRentree?: string) =>
  lierVoeuxAuxEffectifs((filter) => effectifsDb().findOne(filter), "effectif_id", anneeScolaireRentree);

export const hydrateVoeuxEffectifsDECARelations = (anneeScolaireRentree?: string) =>
  lierVoeuxAuxEffectifs((filter) => effectifsDECADb().findOne(filter), "effectif_deca_id", anneeScolaireRentree);

export const hydrateAcademieInVoeux = async () => {
  const INSERT_BATCH_SIZE = 1_000;
  let batch: Array<{ _id: ObjectId; academie_code?: string }> = [];
  const errors = createErrorAggregator("hydrate-academie-in-voeux");

  const cursor = voeuxAffelnetDb().find({ academie_code: { $exists: false } });

  const processBatch = (currentBatch: Array<{ _id: ObjectId; academie_code?: string }>) => {
    if (currentBatch.length === 0) {
      return;
    }

    try {
      const mapped = currentBatch.map(({ _id, academie_code }) => ({
        updateOne: {
          filter: { _id },
          update: {
            $set: {
              academie_code,
            },
          },
        },
      }));

      return voeuxAffelnetDb().bulkWrite(mapped);
    } catch (e) {
      logger.error({ err: e }, "Échec du bulkWrite des voeux Affelnet");
      errors.record(e);
    }
  };

  while (await cursor.hasNext()) {
    const voeu = await cursor.next();
    if (!voeu?.raw?.academie) {
      continue;
    }
    const code = getAcademieById(voeu.raw.academie)?.code;

    if (!code) {
      continue;
    }

    batch.push({
      _id: voeu._id,
      academie_code: code,
    });

    if (batch.length === INSERT_BATCH_SIZE) {
      await processBatch(batch);
      batch = [];
    }
  }

  while (await cursor.hasNext()) {
    const voeu = await cursor.next();
    if (voeu?.raw?.academie) {
      const code = getAcademieById(voeu.raw.academie)?.code;
      await voeuxAffelnetDb().updateOne({ _id: voeu._id }, { $set: { academie_code: code } });
    }
  }

  await processBatch(batch);
  errors.flush();
};
