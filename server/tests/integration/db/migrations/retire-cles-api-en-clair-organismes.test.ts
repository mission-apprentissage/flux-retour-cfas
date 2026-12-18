import { randomUUID } from "node:crypto";

import { generateOrganismeFixture } from "shared/models/fixtures/organisme.fixture";
import { describe, expect, it } from "vitest";

import { organismesDb } from "@/common/model/collections";
import { hashApiKey } from "@/common/utils/cryptoUtils";
import { up } from "@/db/migrations/20261218120000-retire-cles-api-en-clair-organismes";
import { createRandomDossierApprenantApiInputV3 } from "@tests/data/randomizedSample";
import { useMongo } from "@tests/jest/setupMongo";
import { initTestApp } from "@tests/utils/testUtils";

useMongo();

const uai = "0802004U";
const siret = "77937827200016";

const inserer = async (champs: Record<string, unknown>, identite = { uai, siret }) => {
  const organisme = generateOrganismeFixture(identite);
  await organismesDb().insertOne({ ...organisme, ...champs }, { bypassDocumentValidation: true });
  return organisme._id;
};

const relire = async (_id: Awaited<ReturnType<typeof inserer>>) =>
  (await organismesDb().findOne({ _id })) as Record<string, unknown> | null;

const transmettre = async (cle: string) => {
  const { httpClient } = await initTestApp();
  const dossier = createRandomDossierApprenantApiInputV3({
    etablissement_formateur_uai: uai,
    etablissement_formateur_siret: siret,
  });
  return httpClient.post("/api/v3/dossiers-apprenants", [dossier], { headers: { Authorization: `Bearer ${cle}` } });
};

describe("migration retire-cles-api-en-clair-organismes", () => {
  it("efface la clé en clair, garde son empreinte et la clé installée dans l'ERP", async () => {
    const cle = randomUUID();
    const _id = await inserer({
      api_key: cle,
      api_key_hash: hashApiKey(cle),
      api_key_last4: cle.slice(-4),
      mode_de_transmission: "API",
    });
    const { api_key: _cle, ...attendu } = (await relire(_id)) ?? {};

    await up();
    await up();

    expect(await relire(_id)).toStrictEqual(attendu);
    expect((await transmettre(cle)).status).toBe(200);
  });

  it("hache une clé restée sans empreinte avant de l'effacer", async () => {
    const cle = randomUUID();
    const _id = await inserer({ api_key: cle, mode_de_transmission: "API" });

    await up();

    const apres = await relire(_id);
    expect(apres).toMatchObject({ api_key_hash: hashApiKey(cle), api_key_last4: cle.slice(-4) });
    expect(apres).not.toHaveProperty("api_key");
    expect((await transmettre(cle)).status).toBe(200);
  });

  it("efface l'archive d'une clé révoquée et garde la trace de la révocation", async () => {
    const revoqueeLe = new Date("2026-06-01");
    const _id = await inserer({
      api_key_revoked_value: randomUUID(),
      api_key_revoked_at: revoqueeLe,
      api_key_revoked_reason: "inactif_12_mois",
    });

    await up();

    const apres = await relire(_id);
    expect(apres).not.toHaveProperty("api_key_revoked_value");
    expect(apres).not.toHaveProperty("api_key_hash");
    expect(apres).toMatchObject({ api_key_revoked_at: revoqueeLe, api_key_revoked_reason: "inactif_12_mois" });
  });

  it("laisse des organismes conformes au schéma et ne touche pas ceux sans clé", async () => {
    const sansCle = await inserer({}, { uai: "0133336F", siret: "42334912500066" });
    const cleVide = await inserer({ api_key: "" }, { uai: "0597114M", siret: "13002975400020" });
    const avant = await relire(sansCle);

    await up();

    expect(await relire(sansCle)).toStrictEqual(avant);
    expect(await relire(cleVide)).not.toHaveProperty("api_key");
    expect(await relire(cleVide)).not.toHaveProperty("api_key_hash");
    const { modifiedCount } = await organismesDb().updateMany(
      { _id: { $in: [sansCle, cleVide] } },
      { $set: { ferme: true } }
    );
    expect(modifiedCount).toBe(2);
  });
});
