import config from "@/config";

import { ApiAlternanceClient } from "./clientResilient";

export const apiAlternanceClient = new ApiAlternanceClient({
  endpoint: "https://api.apprentissage.beta.gouv.fr/api",
  key: config.apiAlternance.key,
  debit: config.apiAlternance.debit,
});
