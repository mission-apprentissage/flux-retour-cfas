import { randomUUID } from "node:crypto";

import { generateOrganismeFixture } from "shared/models/fixtures/organisme.fixture";
import { describe, expect, it } from "vitest";

import { organismesDb } from "@/common/model/collections";
import { hashApiKey } from "@/common/utils/cryptoUtils";
import { up } from "@/db/migrations/20261216160000-hachage-cles-api-organismes";
import { createRandomDossierApprenantApiInputV3 } from "@tests/data/randomizedSample";
import { useMongo } from "@tests/jest/setupMongo";
import { initTestApp } from "@tests/utils/testUtils";

useMongo();

const uai = "0802004U";
const siret = "77937827200016";

const insererAvantMigration = async (champs: Record<string, unknown>, identite = { uai, siret }) => {
  const organisme = generateOrganismeFixture(identite);
  await organismesDb().insertOne({ ...organisme, ...champs }, { bypassDocumentValidation: true });
  return organisme._id;
};

const relire = async (_id: Awaited<ReturnType<typeof insererAvantMigration>>) =>
  (await organismesDb().findOne({ _id })) as Record<string, unknown> | null;

describe("migration hachage-cles-api-organismes", () => {
  it("garde valide la clé déjà installée dans l'ERP, sans rien retirer du document", async () => {
    const cle = randomUUID();
    const _id = await insererAvantMigration({ api_key: cle, mode_de_transmission: "API" });
    const avant = await relire(_id);

    await up();
    await up();

    expect(await relire(_id)).toStrictEqual({
      ...avant,
      api_key_hash: hashApiKey(cle),
      api_key_last4: cle.slice(-4),
    });

    const { httpClient } = await initTestApp();
    const dossier = createRandomDossierApprenantApiInputV3({
      etablissement_formateur_uai: uai,
      etablissement_formateur_siret: siret,
    });
    const push = (bearer: string) =>
      httpClient.post("/api/v3/dossiers-apprenants", [dossier], { headers: { Authorization: `Bearer ${bearer}` } });

    expect((await push(cle)).status).toBe(200);
    expect((await push(hashApiKey(cle))).status).toBe(403);
  });

  it("ne rend pas valide une clé révoquée et garde son archive", async () => {
    const _id = await insererAvantMigration({
      api_key_revoked_value: randomUUID(),
      api_key_revoked_at: new Date("2026-06-01"),
      api_key_revoked_reason: "inactif_12_mois",
    });
    const avant = await relire(_id);

    await up();

    expect(await relire(_id)).toStrictEqual(avant);
  });

  it("hache la clé régénérée après une révocation, pas l'ancienne", async () => {
    const cleRegeneree = randomUUID();
    const cleRevoquee = randomUUID();
    const _id = await insererAvantMigration({ api_key: cleRegeneree, api_key_revoked_value: cleRevoquee });

    await up();

    expect(await relire(_id)).toMatchObject({
      api_key_hash: hashApiKey(cleRegeneree),
      api_key_revoked_value: cleRevoquee,
    });
  });

  it("laisse intact un organisme sans clé ou déjà migré", async () => {
    const sansCle = await insererAvantMigration({ api_key: null }, { uai: "0133336F", siret: "42334912500066" });
    const dejaMigre = await insererAvantMigration(
      { api_key_hash: hashApiKey("cle"), api_key_last4: "cle" },
      { uai: "0597114M", siret: "13002975400020" }
    );
    const avant = [await relire(sansCle), await relire(dejaMigre)];

    await up();

    expect([await relire(sansCle), await relire(dejaMigre)]).toStrictEqual(avant);
  });
});
