import type { CreateIndexesOptions, IndexSpecification } from "mongodb";
import { z } from "zod";

import { VINGT_QUATRE_MOIS_EN_SECONDES } from "./common";
import { zInvitation } from "./invitations.model";

const collectionName = "invitationsArchive";

const indexes: [IndexSpecification, CreateIndexesOptions][] = [
  [{ author_id: 1 }, { name: "author_id" }],
  [{ created_at: 1 }, { name: "ttl_created_at", expireAfterSeconds: VINGT_QUATRE_MOIS_EN_SECONDES }],
];

const zInvitationArchive = zInvitation.omit({ token: true }).extend({
  expires_at: zInvitation.shape.expires_at.optional(),
});

export type IInvitationArchive = z.output<typeof zInvitationArchive>;

export default { zod: zInvitationArchive, indexes, collectionName };
