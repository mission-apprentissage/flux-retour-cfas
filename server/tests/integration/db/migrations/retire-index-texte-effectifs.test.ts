import { describe, expect, it } from "vitest";

import { effectifsDb, effectifsDECADb } from "@/common/model/collections";
import { createIndexes } from "@/common/model/indexes";
import { up } from "@/db/migrations/20261209120000-retire-index-texte-effectifs";
import { useMongo } from "@tests/jest/setupMongo";

useMongo();

const collections = () => [effectifsDb(), effectifsDECADb()];

const nomsIndex = async (collection: ReturnType<typeof effectifsDb> | ReturnType<typeof effectifsDECADb>) =>
  (await collection.indexes()).map((index) => index.name);

describe("migration retire-index-texte-effectifs", () => {
  it("retire l'index texte et garde les autres index", async () => {
    for (const collection of collections()) {
      await collection.dropIndexes();
      await collection.createIndex(
        {
          "apprenant.nom": "text",
          "apprenant.prenom": "text",
          annee_scolaire: "text",
          id_erp_apprenant: "text",
        },
        { name: "nom_prenom_annsco_iderp_text", default_language: "french" }
      );
      await collection.createIndex({ annee_scolaire: 1 }, { name: "annee_scolaire" });
    }

    await up();
    await up();

    for (const collection of collections()) {
      const noms = await nomsIndex(collection);
      expect(noms).not.toContain("nom_prenom_annsco_iderp_text");
      expect(noms).toContain("annee_scolaire");
    }
  });

  it("le modèle ne recrée plus l'index texte", async () => {
    for (const collection of collections()) {
      await collection.dropIndexes();
    }
    await createIndexes();

    await up();

    for (const collection of collections()) {
      expect((await collection.indexes()).some((index) => index.key._fts === "text")).toBe(false);
    }
  });
});
