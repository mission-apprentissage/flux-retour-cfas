import type { CreateIndexesOptions, IndexSpecification } from "mongodb";
import { z } from "zod";

import { zInvitation } from "./invitations.model";

const collectionName = "invitationsArchive";

const indexes: [IndexSpecification, CreateIndexesOptions][] = [[{ author_id: 1 }, { name: "author_id" }]];

export type IInvitationArchive = z.output<typeof zInvitation>;

export default { zod: zInvitation, indexes, collectionName };
