import { strict as assert } from "assert";

import { AxiosInstance } from "axiosist";
import merge from "lodash-es/merge";
import { ObjectId } from "mongodb";
import { IEffectif } from "shared/models/data/effectifs.model";
import type { IEffectifDECA } from "shared/models/data/effectifsDECA.model";
import { IOrganisme } from "shared/models/data/organismes.model";
import type { PartialDeep } from "type-fest";
import { it, describe, beforeEach, expect } from "vitest";

import { effectifsDb, effectifsDECADb, organismesDb, sipaUsersDb } from "@/common/model/collections";
import { createSipaToken } from "@/common/utils/jwtUtils";
import { hash } from "@/common/utils/passwordUtils";
import { createRandomOrganisme, createSampleEffectif } from "@tests/data/randomizedSample";
import { useMongo } from "@tests/jest/setupMongo";
import { id, initTestApp } from "@tests/utils/testUtils";

const SIPA_USERNAME = "sipa-contrat-test";
const D = (s: string) => new Date(`${s}T00:00:00.000Z`);
const HORODATAGE = D("2026-10-01");

const makeOrganisme = (oid: string, champs: Pick<IOrganisme, "nom" | "uai" | "siret" | "adresse">): IOrganisme =>
  ({ ...createRandomOrganisme({ siret: champs.siret }), ...champs, _id: new ObjectId(oid) }) as IOrganisme;

const orgLille = makeOrganisme(id(101), {
  nom: "CFA CONTRAT LILLE",
  uai: "0590001A",
  siret: "19040492100016",
  adresse: { complete: "1 RUE DU CONTRAT 59000 LILLE", departement: "59" },
});
const orgCorse = makeOrganisme(id(102), {
  nom: "CFA CONTRAT AJACCIO",
  uai: "6200001B",
  siret: "77568013501139",
  adresse: { complete: "2 COURS DU CONTRAT 20000 AJACCIO", departement: "2A" },
});
const orgReunion = makeOrganisme(id(103), {
  nom: "CFA CONTRAT SAINT-DENIS",
  uai: "9740001C",
  siret: "41461021200014",
  adresse: { numero: 5, voie: "RUE DU PORT", code_postal: "97400", commune: "SAINT-DENIS", departement: "974" },
});

const base = (): PartialDeep<IEffectif> => ({
  apprenant: { date_de_naissance: D("2009-01-01"), ine: null },
  formation: {
    date_entree: D("2025-09-15"),
    date_inscription: D("2025-07-01"),
    date_fin: D("2027-06-30"),
    niveau: "4",
    libelle_long: "BAC PRO CONTRAT",
  },
  contrats: [],
  created_at: HORODATAGE,
  updated_at: HORODATAGE,
});

async function construire(organisme: IOrganisme, params: PartialDeep<IEffectif>) {
  return { _id: new ObjectId(), ...(await createSampleEffectif(merge({ organisme }, base(), params))) };
}

async function insererErp(organisme: IOrganisme, params: PartialDeep<IEffectif>) {
  await effectifsDb().insertOne((await construire(organisme, merge({ source: "ERP" }, params))) as IEffectif);
}

async function insererDeca(organisme: IOrganisme, params: PartialDeep<IEffectif>) {
  const effectif = await construire(organisme, merge({ source: "DECA" }, params));
  await effectifsDECADb().insertOne({ ...effectif, deca_raw_id: new ObjectId() } as IEffectifDECA);
}

let httpClient: AxiosInstance;
let authToken: string;

async function getSuivi(params: Record<string, unknown>) {
  return httpClient.get("/api/v2/affelnet/suivi", {
    params: {
      dateDebutFormationMin: "2025-06-01",
      dateDebutFormationMax: "2026-05-31",
      departements: "059,02A,974",
      ...params,
    },
    headers: { Authorization: `Bearer ${authToken}` },
  });
}

describe("Contrat de sortie figé de GET /api/v2/affelnet/suivi", () => {
  useMongo();
  beforeEach(async () => {
    const app = await initTestApp();
    httpClient = app.httpClient;
    await organismesDb().insertMany([orgLille, orgCorse, orgReunion]);
    await sipaUsersDb().insertOne({
      _id: new ObjectId(),
      username: SIPA_USERNAME,
      password: hash("sipa-contrat-password"),
      created_at: new Date(),
    });
    authToken = createSipaToken(SIPA_USERNAME);
  });

  it("réponse complète sur un jeu fixe : filtres, dédoublonnage, ruptures, adresses, départements", async () => {
    const contrat = { date_debut: D("2025-09-15"), date_fin: D("2027-06-30") };
    const rompu = { date_debut: D("2025-09-15"), date_fin: D("2027-06-30"), date_rupture: D("2025-12-01") };

    await insererErp(orgLille, {
      apprenant: { nom: "ALPHA", prenom: "Anne", ine: "111111111AA" },
      contrats: [contrat],
    });
    await insererErp(orgLille, { apprenant: { nom: "BRAVO", prenom: "Bob", ine: "222222222BB" } });
    await insererDeca(orgLille, {
      apprenant: { nom: "BRAVO", prenom: "Bob" },
      contrats: [{ date_debut: D("2025-10-01"), date_fin: D("2027-06-30") }],
    });
    await insererErp(orgLille, { apprenant: { nom: "CHARLIE", prenom: "Chloe" }, contrats: [rompu] });
    await insererDeca(orgLille, {
      apprenant: { nom: "DELTA", prenom: "Dan" },
      contrats: [{ ...rompu, date_rupture: D("2099-12-31") }],
    });
    await insererErp(orgCorse, { apprenant: { nom: "ECHO", prenom: "Eva" } });
    await insererErp(orgLille, { apprenant: { nom: "FOXTROT", prenom: "Fred", date_de_naissance: D("2005-01-01") } });
    await insererErp(orgLille, { apprenant: { nom: "GOLF", prenom: "Gus" }, formation: { niveau: "6" } });
    await insererErp(orgLille, {
      apprenant: { nom: "HOTEL", prenom: "Hugo" },
      formation: { date_entree: D("2026-07-01") },
    });
    await insererErp(orgReunion, {
      apprenant: { nom: "INDIA", prenom: "Ines", date_de_naissance: new Date("2009-02-14T22:00:00.000Z") },
    });
    await insererErp(orgLille, {
      apprenant: { nom: "JULIET", prenom: "Jade" },
      formation: { date_inscription: D("2025-07-01"), libelle_long: "ANCIENNE INSCRIPTION" },
    });
    await insererErp(orgLille, {
      apprenant: { nom: "JULIET", prenom: "Jade" },
      formation: { date_inscription: D("2025-08-01"), libelle_long: "INSCRIPTION RECENTE" },
    });
    await insererErp(orgLille, {
      apprenant: { nom: "KILO", prenom: "Kim" },
      contrats: [rompu, { date_debut: D("2026-01-05"), date_fin: D("2027-06-30"), date_rupture: null }],
    });

    const response = await getSuivi({});

    assert.strictEqual(response.status, 200);
    expect(response.data).toMatchSnapshot();
  });

  it("pagination : 1 000 élèves par page, ordre stable, page 2 complète", async () => {
    const modele = await construire(orgLille, { source: "ERP", apprenant: { prenom: "Test" } });
    const nom = (n: number) => `ELEVE${String(n).padStart(4, "0")}`;
    await effectifsDb().insertMany(
      Array.from(
        { length: 1002 },
        (_, n) =>
          ({
            ...modele,
            _id: new ObjectId(),
            id_erp_apprenant: `contrat-${n}`,
            apprenant: { ...modele.apprenant, nom: nom(n) },
          }) as IEffectif
      )
    );

    const page1 = await getSuivi({ departements: "059", page: "1" });
    const page2 = await getSuivi({ departements: "059", page: "2" });

    assert.deepStrictEqual(page1.data.metadonnees, { page: 1, totalPages: 2, totalElements: 1002 });
    assert.deepStrictEqual(
      page1.data.effectifs.map((e: { apprenant: { nom: string } }) => e.apprenant.nom),
      Array.from({ length: 1000 }, (_, n) => nom(n))
    );
    expect(page1.data.effectifs[0]).toMatchSnapshot();
    expect(page2.data).toMatchSnapshot();
  });
});
