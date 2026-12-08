import type { CreateIndexesOptions, IndexSpecification } from "mongodb";
import { z } from "zod";
import { zObjectId } from "zod-mongodb-schema";

const collectionName = "opcos";

const indexes: [IndexSpecification, CreateIndexesOptions][] = [];

const zOpco = z.object({
  _id: zObjectId,
  name: z.string(),
});

export type IOpcos = z.output<typeof zOpco>;

export default { zod: zOpco, indexes, collectionName };
