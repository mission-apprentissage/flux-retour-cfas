import { ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";

import { getDatabase } from "@/common/mongodb";
import {
  restaurerVoeuxSupprimesParCampagneSuivante,
  up,
} from "@/db/migrations/20261214120000-restaure-voeux-affelnet-supprimes-par-campagne-suivante";
import { useMongo } from "@tests/jest/setupMongo";

useMongo();

const voeu = (annee_scolaire_rentree: string | null, deleted_at?: Date) => ({
  _id: new ObjectId(),
  created_at: new Date("2025-07-17T20:00:00Z"),
  updated_at: new Date("2025-07-17T20:00:00Z"),
  is_contacted: false,
  annee_scolaire_rentree,
  raw: { ine: "INE" },
  _computed: { formation: {}, organisme: {} },
  ...(deleted_at ? { deleted_at } : {}),
});

describe("migration restaure-voeux-affelnet-supprimes-par-campagne-suivante", () => {
  it("restaure les vœux supprimés par l'import d'une campagne suivante, sur plusieurs lots", async () => {
    const importDe2026 = new Date("2026-06-17T14:00:00Z");
    const supprimesEn2026 = [voeu("2025", importDe2026), voeu("2025", importDe2026), voeu("2024", importDe2026)];
    const supprimeDansSaCampagne = voeu("2025", new Date("2025-09-10T10:00:00Z"));
    const actif = voeu("2025");
    const sansCampagne = voeu(null, importDe2026);
    const voeuxAffelnet = getDatabase().collection("voeuxAffelnet");
    await voeuxAffelnet.insertMany([...supprimesEn2026, supprimeDansSaCampagne, actif, sansCampagne]);

    await restaurerVoeuxSupprimesParCampagneSuivante(getDatabase(), 2);
    await up(getDatabase());

    for (const { _id } of supprimesEn2026) {
      expect(await voeuxAffelnet.findOne({ _id })).not.toHaveProperty("deleted_at");
    }
    expect(await voeuxAffelnet.findOne({ _id: supprimeDansSaCampagne._id })).toStrictEqual(supprimeDansSaCampagne);
    expect(await voeuxAffelnet.findOne({ _id: actif._id })).toStrictEqual(actif);
    expect(await voeuxAffelnet.findOne({ _id: sansCampagne._id })).toStrictEqual(sansCampagne);
  });
});
