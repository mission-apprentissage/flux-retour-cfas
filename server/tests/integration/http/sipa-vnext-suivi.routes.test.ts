import { sipaVnextEffectifsDb, sipaVnextEffectifsDECADb, sipaVnextUsersDb } from "@/common/model/collections";
import { createSipaVnextToken } from "@/common/utils/jwtUtils";

import { describeSuiviSipa } from "./sipaSuiviSuite";

let n = 0;

describeSuiviSipa({
  chemin: "/api/vnext/affelnet/suivi",
  effectifs: sipaVnextEffectifsDb,
  effectifsDECA: sipaVnextEffectifsDECADb,
  comptes: sipaVnextUsersDb,
  creerJeton: createSipaVnextToken,
  marqueur: () => `SIPA_VNEXT_VOLUME_test_${n++}`,
});
