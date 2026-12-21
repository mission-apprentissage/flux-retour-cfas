import type { CreateIndexesOptions, IndexSpecification } from "mongodb";
import { z } from "zod";
import { zObjectId } from "zod-mongodb-schema";

import { zMissionLocaleStatsCompteurs, zMissionLocaleStatsSegments } from "./missionLocaleStats.model";

const collectionName = "missionLocaleStatsPurges";

const indexes: [IndexSpecification, CreateIndexesOptions][] = [[{ mission_locale_id: 1, mois: 1 }, { unique: true }]];

export const zMissionLocaleStatsPurges = z.object({
  _id: zObjectId,
  mission_locale_id: zObjectId.describe("Mission locale des dossiers supprimés"),
  mois: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .describe(
      "Mois, en UTC comme les photos, de la création des dossiers supprimés, ou de l'envoi de leur collaboration pour les segments collab"
    ),
  stats: zMissionLocaleStatsCompteurs.describe("Contribution des dossiers supprimés aux photos de la mission locale"),
  segments: zMissionLocaleStatsSegments.describe("Contribution des dossiers supprimés aux segments des photos"),
  masques_a_l_activation: z
    .object({ stats: zMissionLocaleStatsCompteurs, segments: zMissionLocaleStatsSegments })
    .optional()
    .describe(
      "Part des dossiers supprimés d'une mission locale non activée que son activation masquera, retirée des compteurs à l'activation"
    ),
  updated_at: z.date().describe("Date du dernier ajout"),
});

export type IMissionLocaleStatsPurges = z.output<typeof zMissionLocaleStatsPurges>;

export default { zod: zMissionLocaleStatsPurges, indexes, collectionName };
