import { ObjectId } from "mongodb";
import type { IEffectif } from "shared/models";
import type { IVoeuAffelnet } from "shared/models/data/voeuxAffelnet.model";
import { describe, expect, it } from "vitest";

import { effectifsDb, voeuxAffelnetDb } from "@/common/model/collections";
import { hydrateVoeuxEffectifsRelations } from "@/jobs/hydrate/affelnet/hydrate-voeux-effectifs";
import { useMongo } from "@tests/jest/setupMongo";
import { testDoc } from "@tests/utils/testUtils";

useMongo();

describe("hydrateVoeuxEffectifsRelations", () => {
  it("relie un vœu à son effectif quand le nom contient des caractères spéciaux de regex", async () => {
    const organismeId = new ObjectId();
    const effectifId = new ObjectId();
    await effectifsDb().insertOne(
      testDoc<IEffectif>({
        _id: effectifId,
        organisme_id: organismeId,
        annee_scolaire: "2026-2027",
        apprenant: { nom: "D'ARC (DE)", prenom: "Jean+" },
      }),
      { bypassDocumentValidation: true }
    );
    const voeuId = new ObjectId();
    await voeuxAffelnetDb().insertOne(
      testDoc<IVoeuAffelnet>({
        _id: voeuId,
        organisme_formateur_id: organismeId,
        annee_scolaire_rentree: "2026",
        raw: { nom: "d'arc (de)", prenom_1: "JEAN+" },
        created_at: new Date(),
        updated_at: new Date(),
        is_contacted: false,
        _computed: { formation: {}, organisme: {} },
      })
    );

    await hydrateVoeuxEffectifsRelations("2026");

    expect((await voeuxAffelnetDb().findOne({ _id: voeuId }))?.effectif_id).toEqual(effectifId);
  });
});
