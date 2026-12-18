import { createHash } from "node:crypto";

import type { AnyBulkWriteOperation, ObjectId } from "mongodb";
import type { IOrganisme } from "shared/models";

import logger from "@/common/logger";
import { organismesDb } from "@/common/model/collections";

export const up = async () => {
  const organismes = await organismesDb()
    .find<{
      _id: ObjectId;
      api_key?: string | null;
    }>({ api_key: { $type: "string", $ne: "" } }, { projection: { _id: 1, api_key: 1 } })
    .toArray();

  const operations = organismes.flatMap<AnyBulkWriteOperation<IOrganisme>>(({ _id, api_key }) =>
    api_key
      ? {
          updateOne: {
            filter: { _id, api_key },
            update: {
              $set: {
                api_key_hash: createHash("sha256").update(api_key).digest("hex"),
                api_key_last4: api_key.slice(-4),
              },
            },
          },
        }
      : []
  );

  for (let i = 0; i < operations.length; i += 1000) {
    await organismesDb().bulkWrite(operations.slice(i, i + 1000), { ordered: false, bypassDocumentValidation: true });
  }

  logger.info({ hachees: operations.length }, "[Migration] Empreinte SHA-256 des clés API des organismes ajoutée");
};
