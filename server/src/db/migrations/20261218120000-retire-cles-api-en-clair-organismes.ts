import { createHash } from "node:crypto";

import type { AnyBulkWriteOperation, ObjectId } from "mongodb";
import type { IOrganisme } from "shared/models";

import logger from "@/common/logger";
import { organismesDb } from "@/common/model/collections";

export const up = async () => {
  const sansEmpreinte = await organismesDb()
    .find<{
      _id: ObjectId;
      api_key: string;
    }>({ api_key: { $type: "string", $ne: "" }, api_key_hash: null }, { projection: { _id: 1, api_key: 1 } })
    .toArray();

  const operations = sansEmpreinte.map<AnyBulkWriteOperation<IOrganisme>>(({ _id, api_key }) => ({
    updateOne: {
      filter: { _id, api_key },
      update: {
        $set: {
          api_key_hash: createHash("sha256").update(api_key).digest("hex"),
          api_key_last4: api_key.slice(-4),
        },
      },
    },
  }));

  for (let i = 0; i < operations.length; i += 1000) {
    await organismesDb().bulkWrite(operations.slice(i, i + 1000), { ordered: false, bypassDocumentValidation: true });
  }

  const { modifiedCount } = await organismesDb().updateMany(
    { $or: [{ api_key: { $exists: true } }, { api_key_revoked_value: { $exists: true } }] },
    { $unset: { api_key: "", api_key_revoked_value: "" } },
    { bypassDocumentValidation: true }
  );

  logger.info(
    { hachees: operations.length, effacees: modifiedCount },
    "[Migration] Clés API en clair retirées des organismes"
  );
};
