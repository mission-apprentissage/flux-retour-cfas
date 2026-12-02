import { strict as assert } from "assert";

import { AxiosInstance } from "axiosist";
import jwt, { type JwtPayload } from "jsonwebtoken";
import merge from "lodash-es/merge";
import { Collection, ObjectId } from "mongodb";
import { IEffectif } from "shared/models/data/effectifs.model";
import { IOrganisme } from "shared/models/data/organismes.model";
import type { PartialDeep } from "type-fest";
import { it, describe, beforeEach } from "vitest";

import {
  effectifsDb,
  organismesDb,
  sipaUsersDb,
  sipaVnextEffectifsDb,
  sipaVnextEffectifsDECADb,
  sipaVnextUsersDb,
} from "@/common/model/collections";
import { createSipaToken, createSipaVnextToken } from "@/common/utils/jwtUtils";
import { hash } from "@/common/utils/passwordUtils";
import config from "@/config";
import { sipaLoginRateLimiter, sipaVnextLoginRateLimiter } from "@/http/server";
import { createRandomOrganisme, createSampleEffectif } from "@tests/data/randomizedSample";
import { useMongo } from "@tests/jest/setupMongo";
import { id, initTestApp } from "@tests/utils/testUtils";

const COMPTE_V2 = "omogen-prod-test";
const COMPTE_VNEXT = "omogen-vnext-test";
const MOT_DE_PASSE = "sipa-vnext-test-password";
const D = (s: string) => new Date(`${s}T00:00:00.000Z`);
const CLES_LIMITEUR = ["unknown", "127.0.0.1", "::1", "::ffff:127.0.0.1"];

const orgLille = { _id: new ObjectId(id(1)), ...createRandomOrganisme({ siret: "19040492100016" }) } as IOrganisme;
orgLille.adresse = { ...orgLille.adresse, departement: "59" };

async function inserer(collection: Collection<IEffectif>, params: PartialDeep<IEffectif>) {
  const effectif = await createSampleEffectif(
    merge(
      { organisme: orgLille },
      {
        apprenant: { date_de_naissance: D("2009-01-01") },
        formation: { date_entree: D("2025-09-15"), niveau: "5" },
        contrats: [],
      },
      params
    )
  );
  await collection.insertOne({ ...effectif, _id: new ObjectId() } as IEffectif);
}

let httpClient: AxiosInstance;

const suivi = (chemin: string, token: string) =>
  httpClient.get(chemin, {
    params: { dateDebutFormationMin: "2025-06-01", dateDebutFormationMax: "2026-05-31", departements: "059" },
    headers: { Authorization: `Bearer ${token}` },
  });

const noms = (data: { effectifs: { apprenant: { nom: string } }[] }) =>
  data.effectifs.map((e) => e.apprenant.nom).sort();

describe("SIPA vnext : bac à sable séparé de la v2", () => {
  useMongo();
  beforeEach(async () => {
    const app = await initTestApp();
    httpClient = app.httpClient;
    await organismesDb().insertOne(orgLille);
    const compte = (username: string) => ({
      _id: new ObjectId(),
      username,
      password: hash(MOT_DE_PASSE),
      created_at: new Date(),
    });
    await sipaUsersDb().insertOne(compte(COMPTE_V2));
    await sipaVnextUsersDb().insertOne(compte(COMPTE_VNEXT));
    await Promise.all(
      CLES_LIMITEUR.flatMap((cle) => [sipaLoginRateLimiter.delete(cle), sipaVnextLoginRateLimiter.delete(cle)])
    );
  });

  describe("POST /api/vnext/auth/login", () => {
    it("renvoie un jeton de portée sipa-vnext", async () => {
      const response = await httpClient.post("/api/vnext/auth/login", {
        username: COMPTE_VNEXT,
        password: MOT_DE_PASSE,
      });

      assert.strictEqual(response.status, 200);
      const decoded = jwt.verify(response.data.token, config.auth.sipa.jwtSecret as string) as JwtPayload;
      assert.strictEqual(decoded.scope, "sipa-vnext");
      assert.strictEqual(response.data.expiresIn, 604800);
    });

    it("refuse un mauvais mot de passe, et un compte v2 ne se connecte pas à vnext (ni l'inverse)", async () => {
      const mauvais = await httpClient.post("/api/vnext/auth/login", { username: COMPTE_VNEXT, password: "faux" });
      const v2SurVnext = await httpClient.post("/api/vnext/auth/login", {
        username: COMPTE_V2,
        password: MOT_DE_PASSE,
      });
      const vnextSurV2 = await httpClient.post("/api/v2/auth/login", {
        username: COMPTE_VNEXT,
        password: MOT_DE_PASSE,
      });

      assert.strictEqual(mauvais.status, 401);
      assert.strictEqual(v2SurVnext.status, 401);
      assert.strictEqual(vnextSurV2.status, 401);
    });

    it("20 échecs de login vnext ne bloquent pas le login v2 depuis la même IP", async () => {
      let dernier;
      for (let i = 0; i < 21; i++) {
        dernier = await httpClient.post("/api/vnext/auth/login", { username: COMPTE_VNEXT, password: "faux" });
      }
      const loginV2 = await httpClient.post("/api/v2/auth/login", { username: COMPTE_V2, password: MOT_DE_PASSE });

      assert.strictEqual(dernier?.status, 429);
      assert.strictEqual(loginV2.status, 200);
    });
  });

  describe("Cloisonnement des jetons", () => {
    it("un jeton vnext est refusé par la v2, un jeton v2 est refusé par vnext", async () => {
      const vnextSurV2 = await suivi("/api/v2/affelnet/suivi", createSipaVnextToken(COMPTE_VNEXT));
      const v2SurVnext = await suivi("/api/vnext/affelnet/suivi", createSipaToken(COMPTE_V2));

      assert.strictEqual(vnextSurV2.status, 403);
      assert.strictEqual(v2SurVnext.status, 403);
    });
  });

  describe("Données servies", () => {
    it("mêmes département et dates : vnext ne sert que le fictif, la v2 que le réel", async () => {
      await inserer(effectifsDb(), { apprenant: { nom: "REEL" }, id_erp_apprenant: "erp-reel" });
      await inserer(sipaVnextEffectifsDb(), {
        apprenant: { nom: "FICTIF" },
        id_erp_apprenant: "SIPA_VNEXT_VOLUME_1",
      });

      const v2 = await suivi("/api/v2/affelnet/suivi", createSipaToken(COMPTE_V2));
      const vnext = await suivi("/api/vnext/affelnet/suivi", createSipaVnextToken(COMPTE_VNEXT));

      assert.deepStrictEqual(noms(v2.data), ["REEL"]);
      assert.deepStrictEqual(noms(vnext.data), ["FICTIF"]);
    });

    it("un document sans marqueur de seed dans une collection vnext n'est pas servi", async () => {
      await inserer(sipaVnextEffectifsDb(), {
        apprenant: { nom: "ACADEMIE" },
        id_erp_apprenant: "SIPA_TEST_NANCY_CDT01",
      });
      await inserer(sipaVnextEffectifsDb(), { apprenant: { nom: "VOLUME" }, id_erp_apprenant: "SIPA_VNEXT_VOLUME_2" });
      await inserer(sipaVnextEffectifsDb(), { apprenant: { nom: "SANSMARQUEUR" }, id_erp_apprenant: "erp-reel" });
      await inserer(
        sipaVnextEffectifsDECADb() as unknown as Collection<IEffectif>,
        {
          source: "DECA",
          apprenant: { nom: "DECASANSMARQUEUR" },
          id_erp_apprenant: "deca-reel",
          deca_raw_id: new ObjectId(),
        } as PartialDeep<IEffectif>
      );

      const { data } = await suivi("/api/vnext/affelnet/suivi", createSipaVnextToken(COMPTE_VNEXT));

      assert.deepStrictEqual(noms(data), ["ACADEMIE", "VOLUME"]);
    });

    it("des collections vnext sans aucun document marqué répondent vide", async () => {
      await inserer(sipaVnextEffectifsDb(), { apprenant: { nom: "SANSMARQUEUR" }, id_erp_apprenant: "erp-reel" });

      const { data } = await suivi("/api/vnext/affelnet/suivi", createSipaVnextToken(COMPTE_VNEXT));

      assert.deepStrictEqual(data, { metadonnees: { page: 1, totalPages: 0, totalElements: 0 }, effectifs: [] });
    });
  });
});
