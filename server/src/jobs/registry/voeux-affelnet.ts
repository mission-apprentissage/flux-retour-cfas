import type { JobDef } from "job-processor";

import {
  hydrateVoeuxEffectifsDECARelations,
  hydrateVoeuxEffectifsRelations,
  hydrateAcademieInVoeux,
} from "../hydrate/affelnet/hydrate-voeux-effectifs";
import { seedSipaVnext } from "../sipa/seed-sipa-vnext";

import { payloadString } from "./payload";

export const voeuxAffelnetJobs = {
  "hydrate:voeux-effectifs-relations": {
    handler: async (job) => {
      const anneeScolaireRentree = payloadString(job.payload, "anneeScolaireRentree");
      await hydrateVoeuxEffectifsRelations(anneeScolaireRentree);
      await hydrateVoeuxEffectifsDECARelations(anneeScolaireRentree);
      return;
    },
  },
  "hydrate:voeux-academie-code": {
    handler: async () => {
      await hydrateAcademieInVoeux();
    },
  },
  "sipa:vnext:seed": {
    handler: async (job) => {
      const payload = job.payload as
        | { cleanup?: boolean; verify?: boolean; dryRun?: boolean; maj?: boolean }
        | undefined;
      return seedSipaVnext({
        cleanup: payload?.cleanup ?? false,
        verify: payload?.verify ?? false,
        dryRun: payload?.dryRun ?? false,
        maj: payload?.maj ?? false,
      });
    },
  },
} satisfies Record<string, JobDef>;
