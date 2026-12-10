import type { JobDef } from "job-processor";

import { computeDailyTransmissions, hydrateAllTransmissions } from "../hydrate/transmissions/hydrate-transmissions";

export const transmissionsJobs = {
  "hydrate:transmission-daily": {
    handler: computeDailyTransmissions,
  },
  "hydrate:transmissions-all": {
    handler: hydrateAllTransmissions,
  },
} satisfies Record<string, JobDef>;
