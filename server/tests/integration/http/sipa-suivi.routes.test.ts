import { effectifsDb, effectifsDECADb, sipaUsersDb } from "@/common/model/collections";
import { createSipaToken } from "@/common/utils/jwtUtils";

import { describeSuiviSipa } from "./sipaSuiviSuite";

describeSuiviSipa({
  chemin: "/api/v2/affelnet/suivi",
  effectifs: effectifsDb,
  effectifsDECA: effectifsDECADb,
  comptes: sipaUsersDb,
  creerJeton: createSipaToken,
});
