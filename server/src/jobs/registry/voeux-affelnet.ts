import type { JobDef } from "job-processor";

import { purgerVoeuxAffelnet } from "../clear/purge-voeux-affelnet";
import { refuserPurgesConcurrentes } from "../clear/verrou-purges";
import {
  hydrateVoeuxEffectifsDECARelations,
  hydrateVoeuxEffectifsRelations,
  hydrateAcademieInVoeux,
} from "../hydrate/affelnet/hydrate-voeux-effectifs";
import { seedSipaVnext } from "../sipa/seed-sipa-vnext";
import { seedSipaVnextVolume } from "../sipa/seed-sipa-vnext-volume";

import { payloadBoolean, payloadNumber, payloadString } from "./payload";

export const voeuxAffelnetJobs = {
  "purge:voeux-affelnet": {
    handler: async (job) => {
      await refuserPurgesConcurrentes(job.name);
      return purgerVoeuxAffelnet({ dryRun: payloadBoolean(job.payload, "dryRun") ?? false });
    },
  },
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
  "sipa:vnext:seed-volume": {
    handler: async (job) =>
      seedSipaVnextVolume({
        departements: (payloadString(job.payload, "departements") ?? "")
          .split(",")
          .map((code) => code.trim())
          .filter(Boolean),
        visiblesParDepartement: payloadNumber(job.payload, "visiblesParDepartement"),
        rentree: payloadNumber(job.payload, "rentree"),
        dryRun: payloadBoolean(job.payload, "dryRun") ?? false,
        cleanup: payloadBoolean(job.payload, "cleanup") ?? false,
      }),
  },
} satisfies Record<string, JobDef>;
