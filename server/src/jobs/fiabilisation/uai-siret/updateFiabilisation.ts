import type { IRechercheOrganismeResponse } from "api-alternance-sdk";
import { STATUT_FIABILISATION_ORGANISME } from "shared/constants";
import type { IAttributionOrganisme } from "shared/models/data/effectifsQueue.model";

import { apiAlternanceClient } from "@/common/apis/apiAlternance/client";
import { estLimiteDeDebit } from "@/common/apis/apiAlternance/clientResilient";
import {
  champsEnErreurDeValidation,
  estRequeteRefusee,
  reportRequeteRefuseeOnce,
} from "@/common/apis/apiAlternance/requeteRefusee";
import { organismesDb } from "@/common/model/collections";
import { reportDependencyHealth } from "@/common/services/sentry/reportOnce";

/** Appelé une fois par organisme du curseur : seule la transition est signalée. */
const HEALTH_KEY = "api-alternance:rechercheOrganisme";

export type FiabilisationUaiSiret = {
  uai: string | null | undefined;
  siret: string | null | undefined;
  statut: "FIABLE" | "NON_FIABLE" | "INCONNU";
  api_response: IRechercheOrganismeResponse | null;
  mode: IAttributionOrganisme["mode"];
};

export function modeAttribution(
  uai: string | null | undefined,
  siret: string | null | undefined,
  resultat: IRechercheOrganismeResponse["resultat"]
): IAttributionOrganisme["mode"] {
  if (!resultat) {
    return "aucun";
  }
  const uaiInchangee = uai == null || resultat.correspondances.uai?.lui_meme === true;
  const siretInchange = siret == null || resultat.correspondances.siret?.lui_meme === true;
  if (uaiInchangee && siretInchange) {
    return "exact";
  }
  if (siretInchange) {
    return "siret";
  }
  if (uaiInchangee) {
    return "uai";
  }
  return "lieu";
}

export async function fiabilisationUaiSiret({
  uai,
  siret,
}: {
  uai: string | null | undefined;
  siret: string | null | undefined;
}): Promise<FiabilisationUaiSiret> {
  return apiAlternanceClient.organisme
    .recherche({ siret, uai })
    .then((apiData): FiabilisationUaiSiret => {
      reportDependencyHealth(HEALTH_KEY, true);
      const couple = apiData.resultat == null ? { uai, siret } : apiData.resultat.organisme.identifiant;

      return {
        ...couple,
        statut:
          apiData.resultat != null ? STATUT_FIABILISATION_ORGANISME.FIABLE : STATUT_FIABILISATION_ORGANISME.NON_FIABLE,
        api_response: apiData,
        mode: modeAttribution(uai, siret, apiData.resultat),
      };
    })
    .catch((error) => {
      if (estRequeteRefusee(error)) {
        const champs = champsEnErreurDeValidation(error.context.errorData);

        if (champs.has("siret") || champs.has("uai")) {
          return {
            uai,
            siret,
            statut: STATUT_FIABILISATION_ORGANISME.NON_FIABLE,
            api_response: null,
            mode: "aucun",
          };
        }

        reportRequeteRefuseeOnce(HEALTH_KEY, error);
        return { uai, siret, statut: "INCONNU", api_response: null, mode: "indisponible" };
      }
      reportDependencyHealth(HEALTH_KEY, false, error, {
        tier: "jour",
        errorKind: estLimiteDeDebit(error) ? "rate-limit" : "upstream",
        upstream: "api-alternance",
      });

      return {
        uai,
        siret,
        statut: "INCONNU",
        api_response: null,
        mode: "indisponible",
      };
    });
}

export async function updateOrganismesFiabilisationStatut() {
  // Reduce the bacth size to prevent idle cursor timeout
  // MongoDB will close the cursor after a period of inactivity
  // Reducing the batch size will make sure the cursor timeout is reset more often
  const cursor = organismesDb().find({ est_dans_le_referentiel: "absent" }, { batchSize: 10 });

  for await (const organisme of cursor) {
    if (!organisme.uai || !organisme.siret) {
      // Dans le future, ce cas ne devrait pas arriver car tous les organismes devraient avoir un UAI et un SIRET
      await organismesDb().updateOne(
        { _id: organisme._id },
        { $set: { fiabilisation_statut: STATUT_FIABILISATION_ORGANISME.NON_FIABLE } }
      );
      continue;
    }

    const result = await fiabilisationUaiSiret({ uai: organisme.uai, siret: organisme.siret });

    if (result.statut === "INCONNU") {
      continue;
    }

    await organismesDb().updateOne(
      { _id: organisme._id },
      {
        $set: {
          fiabilisation_statut: result.statut,
        },
      }
    );
  }
}
