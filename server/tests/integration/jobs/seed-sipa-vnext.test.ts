import { strict as assert } from "assert";

import { ObjectId } from "mongodb";
import { IOrganisme } from "shared/models/data/organismes.model";
import { it, describe, beforeEach, afterEach, vi } from "vitest";

import { getSuiviSipaVnextEffectifs } from "@/common/actions/sipa-vnext.actions";
import {
  effectifsDb,
  effectifsDECADb,
  organismesDb,
  sipaVnextEffectifsDb,
  sipaVnextEffectifsDECADb,
} from "@/common/model/collections";
import { seedSipaVnext } from "@/jobs/sipa/seed-sipa-vnext";
import { createRandomOrganisme } from "@tests/data/randomizedSample";
import { useMongo } from "@tests/jest/setupMongo";

const D = (s: string) => new Date(`${s}T00:00:00.000Z`);

const ORGANISMES_DU_JEU = [
  { uai: "0540081V", siret: "19540081700019", departement: "54" },
  { uai: "0550892W", siret: "78341511000015", departement: "55" },
  { uai: "0881269B", siret: "78334702400086", departement: "88" },
  { uai: "0550861M", siret: "30019718300027", departement: "55" },
];

const REEL = { _id: new ObjectId(), id_erp_apprenant: "SIPA_TEST_NANCY_CDT01", source: "ERP" };

async function compterVnext() {
  return {
    effectifs: await sipaVnextEffectifsDb().countDocuments({}),
    effectifsDECA: await sipaVnextEffectifsDECADb().countDocuments({}),
  };
}

async function vraiesCollections() {
  return {
    effectifs: await effectifsDb().find({}).toArray(),
    effectifsDECA: await effectifsDECADb().find({}).toArray(),
  };
}

describe("sipa:vnext:seed", () => {
  useMongo();
  let avant: Awaited<ReturnType<typeof vraiesCollections>>;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(D("2026-12-01"));
    await organismesDb().insertMany(
      ORGANISMES_DU_JEU.map(({ uai, siret, departement }) => {
        const organisme = createRandomOrganisme();
        return {
          ...organisme,
          _id: new ObjectId(),
          uai,
          siret,
          adresse: { ...organisme.adresse, departement },
        } as IOrganisme;
      })
    );
    await effectifsDb().insertOne(REEL as never, { bypassDocumentValidation: true });
    await effectifsDECADb().insertOne({ ...REEL, _id: new ObjectId() } as never, { bypassDocumentValidation: true });
    avant = await vraiesCollections();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("insère les 21 dossiers dans les collections vnext seulement", async () => {
    await seedSipaVnext({});

    assert.deepStrictEqual(await compterVnext(), { effectifs: 13, effectifsDECA: 8 });
    assert.deepStrictEqual(await vraiesCollections(), avant);
  });

  it("avec --maj, reproduit l'état de la recette : 22 dossiers, PROLAINI (CDT13) rompue et absente de vnext", async () => {
    await seedSipaVnext({});
    await seedSipaVnext({ maj: true });

    assert.deepStrictEqual(await compterVnext(), { effectifs: 13, effectifsDECA: 9 });
    const cdt13 = await sipaVnextEffectifsDECADb().findOne({ id_erp_apprenant: "SIPA_TEST_NANCY_CDT13" });
    assert.deepStrictEqual(cdt13?.contrats?.[0]?.date_rupture, D("2026-09-28"));

    const suivi = await getSuiviSipaVnextEffectifs({
      dateMin: D("2026-09-01"),
      dateMax: D("2026-09-30"),
      departementsDb: ["54", "55", "88"],
      page: 1,
    });
    assert.strictEqual(suivi.metadonnees.totalElements, 20);
    assert.deepStrictEqual(await vraiesCollections(), avant);
  });

  it("--cleanup vide les collections vnext sans toucher aux vraies, même aux dossiers marqués", async () => {
    await seedSipaVnext({});

    await seedSipaVnext({ cleanup: true });

    assert.deepStrictEqual(await compterVnext(), { effectifs: 0, effectifsDECA: 0 });
    assert.deepStrictEqual(await vraiesCollections(), avant);
  });

  it("--dry-run n'écrit rien", async () => {
    await seedSipaVnext({ dryRun: true });

    assert.deepStrictEqual(await compterVnext(), { effectifs: 0, effectifsDECA: 0 });
    assert.deepStrictEqual(await vraiesCollections(), avant);
  });
});
