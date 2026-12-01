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
import { seedSipaVnextVolume } from "@/jobs/sipa/seed-sipa-vnext-volume";
import { createRandomOrganisme } from "@tests/data/randomizedSample";
import { useMongo } from "@tests/jest/setupMongo";

const D = (s: string) => new Date(`${s}T00:00:00.000Z`);

const ORGANISMES_ACADEMIE = [
  { uai: "0540081V", siret: "19540081700019", departement: "54" },
  { uai: "0550892W", siret: "78341511000015", departement: "55" },
  { uai: "0881269B", siret: "78334702400086", departement: "88" },
  { uai: "0550861M", siret: "30019718300027", departement: "55" },
];

let numero = 0;
function organisme(departement: string, params: Partial<IOrganisme> = {}): IOrganisme {
  numero++;
  const base = createRandomOrganisme();
  return {
    ...base,
    _id: new ObjectId(),
    uai: `${String(numero).padStart(7, "0")}A`,
    siret: `9900000000${String(numero).padStart(4, "0")}`,
    ferme: false,
    adresse: { ...base.adresse, departement },
    ...params,
  } as IOrganisme;
}

const FENETRE = {
  2025: { dateMin: D("2025-06-01"), dateMax: D("2026-05-31") },
  2026: { dateMin: D("2026-06-01"), dateMax: D("2027-05-31") },
  2027: { dateMin: D("2027-06-01"), dateMax: D("2028-05-31") },
};

const suivi = (rentree: keyof typeof FENETRE, departementsDb: string[], page = 1) =>
  getSuiviSipaVnextEffectifs({ ...FENETRE[rentree], departementsDb, page });

async function documentsVnext() {
  const sansId = <T extends { _id: ObjectId }>({ _id, ...reste }: T) => reste;
  const tri = { id_erp_apprenant: 1 } as const;
  return {
    effectifs: (await sipaVnextEffectifsDb().find({}).sort(tri).toArray()).map(sansId),
    effectifsDECA: (await sipaVnextEffectifsDECADb().find({}).sort(tri).toArray()).map(sansId),
  };
}

describe("sipa:vnext:seed-volume", () => {
  useMongo();

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(D("2026-12-01"));
    await organismesDb().insertMany([
      ...ORGANISMES_ACADEMIE.map(({ uai, siret, departement }) => organisme(departement, { uai, siret })),
      organisme("57"),
      organisme("14"),
      organisme("14"),
      organisme("975"),
      organisme("61", { ferme: true }),
      organisme("61", { uai: null }),
    ]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("n'écrit que dans les collections vnext, et plusieurs départements renvoient la somme de leurs élèves", async () => {
    await seedSipaVnextVolume({ departements: ["014", "975"], visiblesParDepartement: 20, rentree: 2026 });

    const { metadonnees, effectifs } = await suivi(2026, ["14", "975"]);

    assert.strictEqual(metadonnees.totalElements, 40);
    assert.deepStrictEqual(new Set(effectifs.map((e) => e.organismeFormation.departement)), new Set(["014", "975"]));
    const du975 = effectifs.filter((e) => e.organismeFormation.departement === "975");
    assert.strictEqual(du975.filter((e) => e.source === "DECA").length, 10);
    assert.strictEqual(du975.filter((e) => e.contrats === null).length, 5);
    assert.ok((await sipaVnextEffectifsDECADb().countDocuments({})) > 20);
    assert.strictEqual(await effectifsDb().countDocuments({}), 0);
    assert.strictEqual(await effectifsDECADb().countDocuments({}), 0);
  });

  it("deux runs identiques donnent les mêmes documents", async () => {
    await seedSipaVnextVolume({ departements: ["014"], visiblesParDepartement: 12, rentree: 2026 });
    const premier = await documentsVnext();

    await seedSipaVnextVolume({ departements: ["014"], visiblesParDepartement: 12, rentree: 2026 });

    assert.deepStrictEqual(await documentsVnext(), premier);
  });

  it("la requête 054,055,057,088 a une page 2 sur les deux rentrées", async () => {
    await seedSipaVnext({});
    await seedSipaVnextVolume({ departements: ["057"], visiblesParDepartement: 1200, rentree: 2026 });
    await seedSipaVnextVolume({ departements: ["057"], visiblesParDepartement: 1200, rentree: 2025 });

    const rentree2026 = await suivi(2026, ["54", "55", "57", "88"]);
    const rentree2025 = await suivi(2025, ["54", "55", "57", "88"]);
    const page2 = await suivi(2025, ["54", "55", "57", "88"], 2);

    assert.deepStrictEqual(rentree2026.metadonnees, { page: 1, totalPages: 2, totalElements: 1221 });
    assert.deepStrictEqual(rentree2025.metadonnees, { page: 1, totalPages: 2, totalElements: 1200 });
    assert.strictEqual(page2.effectifs.length, 200);
  });

  it("garde des identités uniques au-delà des 1 640 couples nom et prénom", async () => {
    await seedSipaVnextVolume({ departements: ["975"], visiblesParDepartement: 1700, rentree: 2026 });

    const { metadonnees } = await suivi(2026, ["975"]);

    assert.strictEqual(metadonnees.totalElements, 1700);
  });

  it("relancer une rentrée ne touche ni l'autre rentrée ni les autres départements, et --cleanup ne vide que les départements demandés", async () => {
    await seedSipaVnext({});
    await seedSipaVnextVolume({ departements: ["014", "975"], visiblesParDepartement: 10, rentree: 2025 });
    await seedSipaVnextVolume({ departements: ["014", "975"], visiblesParDepartement: 10, rentree: 2026 });

    await seedSipaVnextVolume({ departements: ["014"], visiblesParDepartement: 30, rentree: 2026 });

    assert.strictEqual((await suivi(2026, ["14"])).metadonnees.totalElements, 30);
    assert.strictEqual((await suivi(2025, ["14"])).metadonnees.totalElements, 10);
    assert.strictEqual((await suivi(2026, ["975"])).metadonnees.totalElements, 10);

    await seedSipaVnextVolume({ departements: ["014"], cleanup: true });

    assert.strictEqual((await suivi(2026, ["14"])).metadonnees.totalElements, 0);
    assert.strictEqual((await suivi(2025, ["14"])).metadonnees.totalElements, 0);
    assert.strictEqual((await suivi(2026, ["975"])).metadonnees.totalElements, 10);
    assert.strictEqual(
      await sipaVnextEffectifsDb().countDocuments({ id_erp_apprenant: { $regex: "^SIPA_TEST_NANCY_" } }),
      13
    );
  });

  it("saute un département sans organisme ouvert avec UAI et SIRET", async () => {
    await seedSipaVnextVolume({ departements: ["061", "014"], visiblesParDepartement: 10, rentree: 2026 });

    assert.strictEqual((await suivi(2026, ["61"])).metadonnees.totalElements, 0);
    assert.strictEqual((await suivi(2026, ["14"])).metadonnees.totalElements, 10);
  });

  it("sur une rentrée à venir, génère les visibles sans rupturant", async () => {
    await seedSipaVnextVolume({ departements: ["014"], visiblesParDepartement: 20, rentree: 2027 });

    assert.strictEqual((await suivi(2027, ["14"])).metadonnees.totalElements, 20);
    assert.strictEqual(
      await sipaVnextEffectifsDECADb().countDocuments({ "contrats.date_rupture": { $type: "date" } }),
      0
    );
  });

  it("--dry-run n'écrit rien, et les paramètres invalides sont refusés", async () => {
    await seedSipaVnextVolume({ departements: ["014"], visiblesParDepartement: 10, rentree: 2026, dryRun: true });

    assert.deepStrictEqual(await documentsVnext(), { effectifs: [], effectifsDECA: [] });
    await assert.rejects(seedSipaVnextVolume({ departements: ["14"], visiblesParDepartement: 10, rentree: 2026 }));
    await assert.rejects(seedSipaVnextVolume({ departements: ["014"], visiblesParDepartement: 0, rentree: 2026 }));
    await assert.rejects(seedSipaVnextVolume({ departements: ["014"], visiblesParDepartement: 10 }));
    await assert.rejects(seedSipaVnextVolume({ departements: [], visiblesParDepartement: 10, rentree: 2026 }));
  });
});
