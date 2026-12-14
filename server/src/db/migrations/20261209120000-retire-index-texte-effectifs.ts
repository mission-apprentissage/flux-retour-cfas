import logger from "@/common/logger";
import { effectifsDb, effectifsDECADb } from "@/common/model/collections";

const INDEX_TEXTE = "nom_prenom_annsco_iderp_text";

export const up = async () => {
  for (const collection of [effectifsDb(), effectifsDECADb()]) {
    const indexes = await collection.indexes().catch(() => []);
    if (indexes.some((index) => index.name === INDEX_TEXTE)) {
      await collection.dropIndex(INDEX_TEXTE);
      logger.info({ collection: collection.collectionName }, "[Migration] Index texte des effectifs retiré");
    }
  }
};
