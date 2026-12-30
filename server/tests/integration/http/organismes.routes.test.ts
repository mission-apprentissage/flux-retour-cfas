import { strict as assert } from "assert";

import { AxiosInstance } from "axiosist";
import { pick } from "lodash-es";
import { ObjectId } from "mongodb";
import { it, describe, beforeEach } from "vitest";

import { organismesDb } from "@/common/model/collections";
import config from "@/config";
import { useMongo } from "@tests/jest/setupMongo";
import { initTestApp } from "@tests/utils/testUtils";

let httpClient: AxiosInstance;

describe("Routes Organismes for API referentiel", () => {
  useMongo();
  beforeEach(async () => {
    const app = await initTestApp();
    httpClient = app.httpClient;
  });

  it("Vérifie que la route /organismes renvoie une 401 si aucune apiKey n'est fournie", async () => {
    const response = await httpClient.post("/api/organismes");
    assert.strictEqual(response.status, 401);
  });

  it("Vérifie que la route /organismes renvoie une 401 si une mauvaise apiKey est fournie", async () => {
    const response = await httpClient.post("/api/organismes", { apiKey: "BAD_API_KEY" });
    assert.strictEqual(response.status, 401);
  });

  it("Vérifie que la route /organismes renvoie une 200 avec des données si une bonne apiKey est fournie", async () => {
    const response = await httpClient.post("/api/organismes", { apiKey: config.organismesConsultationApiKey });
    assert.strictEqual(response.status, 200);
  });

  describe("avec une bonne apiKey", () => {
    const CHAMPS = ["uai", "siret", "nom", "nature", "reseaux", "adresse", "est_dans_le_referentiel", "ferme"];

    const organismes = [
      {
        _id: new ObjectId("650000000000000000000003"),
        uai: "0750003A",
        siret: "10000000000003",
        nom: "CFA C",
        nature: "responsable",
        reseaux: ["AGRI"],
        est_dans_le_referentiel: "absent",
        ferme: true,
      },
      {
        _id: new ObjectId("650000000000000000000001"),
        uai: "0750001A",
        siret: "10000000000001",
        nom: "CFA A",
        nature: "formateur",
        reseaux: ["CMA", "AGRI"],
        est_dans_le_referentiel: "present",
        ferme: false,
      },
      {
        _id: new ObjectId("650000000000000000000002"),
        uai: "0750002A",
        siret: "10000000000002",
        nom: "CFA B",
        nature: "formateur",
        reseaux: [],
        est_dans_le_referentiel: "present",
        ferme: false,
      },
    ] as const;

    const attendu = (...suffixes: number[]) =>
      suffixes.map((suffixe) => {
        const organisme = organismes.find(({ siret }) => siret === `1000000000000${suffixe}`);
        return pick({ ...organisme, adresse: { departement: "75" } }, CHAMPS);
      });

    const appeler = (params: Record<string, unknown> = {}) =>
      httpClient.post("/api/organismes", { apiKey: config.organismesConsultationApiKey }, { params });

    const filtrer = (query: unknown) => appeler({ query: JSON.stringify(query) });

    beforeEach(async () => {
      await organismesDb().insertMany(
        organismes.map((organisme) => ({
          ...organisme,
          reseaux: [...organisme.reseaux],
          adresse: { departement: "75" },
          raison_sociale: "Raison sociale",
          api_key: `cle-${organisme.siret}`,
          formations_count: 0,
          contacts_from_referentiel: [],
          created_at: new Date(),
          updated_at: new Date(),
        }))
      );
    });

    it("renvoie tous les organismes pour l'appel du référentiel (limit=100000 sans query)", async () => {
      const response = await appeler({ limit: 100000 });

      assert.strictEqual(response.status, 200);
      assert.deepStrictEqual(response.data, {
        organismes: attendu(1, 2, 3),
        pagination: { page: 1, resultats_par_page: 100000, nombre_de_page: 1, total: 3 },
      });
    });

    it("applique la pagination par défaut", async () => {
      const response = await appeler();

      assert.strictEqual(response.status, 200);
      assert.deepStrictEqual(response.data.pagination, {
        page: 1,
        resultats_par_page: 50,
        nombre_de_page: 1,
        total: 3,
      });
    });

    it("pagine dans un ordre stable", async () => {
      const page1 = await appeler({ limit: 2, page: 1 });
      const page2 = await appeler({ limit: 2, page: 2 });

      assert.deepStrictEqual(page1.data, {
        organismes: attendu(1, 2),
        pagination: { page: 1, resultats_par_page: 2, nombre_de_page: 2, total: 3 },
      });
      assert.deepStrictEqual(page2.data, {
        organismes: attendu(3),
        pagination: { page: 2, resultats_par_page: 2, nombre_de_page: 2, total: 3 },
      });
    });

    it("ne renvoie aucun champ hors liste", async () => {
      const response = await appeler();

      assert.strictEqual(response.data.organismes.length, 3);
      for (const organisme of response.data.organismes) {
        assert.deepStrictEqual(Object.keys(organisme).sort(), [...CHAMPS].sort());
      }
    });

    it.each([
      ["un objet vide", {}, [1, 2, 3]],
      ["uai", { uai: "0750001A" }, [1]],
      ["siret", { siret: "10000000000002" }, [2]],
      ["nom", { nom: "CFA C" }, [3]],
      ["nature", { nature: "formateur" }, [1, 2]],
      ["reseaux", { reseaux: "AGRI" }, [1, 3]],
      ["est_dans_le_referentiel", { est_dans_le_referentiel: "absent" }, [3]],
      ["ferme", { ferme: false }, [1, 2]],
      ["$eq", { siret: { $eq: "10000000000001" } }, [1]],
      ["$in", { siret: { $in: ["10000000000001", "10000000000003"] } }, [1, 3]],
      ["plusieurs champs", { nature: "formateur", reseaux: { $in: ["CMA"] } }, [1]],
      ["100 valeurs dans $in", { uai: { $in: Array(100).fill("0750002A") } }, [2]],
    ])("accepte un filtre autorisé : %s", async (_nom, query, suffixes) => {
      const response = await filtrer(query);

      assert.strictEqual(response.status, 200);
      assert.deepStrictEqual(response.data, {
        organismes: attendu(...suffixes),
        pagination: { page: 1, resultats_par_page: 50, nombre_de_page: 1, total: suffixes.length },
      });
    });

    it.each([
      ["api_key", { api_key: "cle-10000000000001" }],
      ["un champ non renvoyé", { raison_sociale: "Raison sociale" }],
      ["_id", { _id: "650000000000000000000001" }],
      ["un sous-champ", { "adresse.departement": "75" }],
      ["$where", { $where: "true" }],
      ["$expr", { $expr: { $eq: ["$siret", "10000000000001"] } }],
      ["$or", { $or: [{ siret: "10000000000001" }] }],
      ["$and", { $and: [{ siret: "10000000000001" }] }],
      ["$regex", { siret: { $regex: "^1" } }],
      ["$ne", { siret: { $ne: "10000000000001" } }],
      ["$eq accompagné de $regex", { siret: { $eq: "10000000000001", $regex: "^1" } }],
      ["un opérateur imbriqué dans $eq", { siret: { $eq: { $regex: "^1" } } }],
      ["un opérateur imbriqué dans $in", { siret: { $in: [{ $regex: "^1" }] } }],
      ["un opérateur imbriqué dans $not", { siret: { $not: { $eq: "10000000000001" } } }],
      ["un objet sans opérateur", { siret: {} }],
      ["un mauvais type", { siret: 10000000000001 }],
      ["101 valeurs dans $in", { uai: { $in: Array(101).fill("0750002A") } }],
      ["null", null],
      ["un tableau", []],
      ["un nombre", 12],
    ])("refuse un filtre non autorisé : %s", async (_nom, query) => {
      const response = await filtrer(query);

      assert.strictEqual(response.status, 400);
      assert.strictEqual(response.data.organismes, undefined);
    });

    it.each([
      ["query invalide", { query: "{siret" }],
      ["query vide", { query: "" }],
      ["query avec __proto__", { query: '{"__proto__":{"api_key":"x"}}' }],
      ["limit=0", { limit: 0 }],
      ["limit négatif", { limit: -1 }],
      ["limit vide", { limit: "" }],
      ["limit décimal", { limit: 1.5 }],
      ["limit au-delà du maximum", { limit: 100001 }],
      ["page=0", { page: 0 }],
      ["page négative", { page: -1 }],
      ["page décimale", { page: 1.5 }],
      ["page au-delà du maximum", { page: 100001 }],
      ["paramètre inconnu", { sort: "siret" }],
    ])("refuse un paramètre invalide : %s", async (_nom, params) => {
      const response = await appeler(params);

      assert.strictEqual(response.status, 400);
      assert.strictEqual(response.data.organismes, undefined);
    });
  });
});
