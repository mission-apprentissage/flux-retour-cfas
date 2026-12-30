import { AxiosInstance } from "axiosist";
import { ObjectId } from "mongodb";
import { it, expect, describe, beforeEach } from "vitest";

import { organisationsDb, usersMigrationDb } from "@/common/model/collections";
import { useMongo } from "@tests/jest/setupMongo";
import { expectUnauthorizedError, id, initTestApp, testPasswordHash } from "@tests/utils/testUtils";

const userId = new ObjectId(id(1));
const userEmail = "user@example.org";

let app: Awaited<ReturnType<typeof initTestApp>>;
let httpClient: AxiosInstance;

const findUser = () => usersMigrationDb().findOne({ _id: userId });

describe("Routes profile", () => {
  useMongo();
  beforeEach(async () => {
    app = await initTestApp();
    httpClient = app.httpClient;
    await organisationsDb().insertOne({
      _id: new ObjectId(id(1)),
      type: "DREETS",
      code_region: "53",
      created_at: new Date(),
    });
    await usersMigrationDb().insertOne({
      _id: userId,
      account_status: "CONFIRMED",
      created_at: new Date(),
      password_updated_at: new Date(),
      civility: "Madame",
      nom: "Dupont",
      prenom: "Jean",
      telephone: "0102030405",
      email: userEmail,
      password: testPasswordHash,
      has_accept_cgu_version: "v0.1",
      organisation_id: new ObjectId(id(1)),
    });
  });

  describe("PUT /api/v1/profile/user - mise à jour du profil", () => {
    it("Erreur si non authentifié", async () => {
      const response = await httpClient.put("/api/v1/profile/user", { nom: "Martin" });

      expectUnauthorizedError(response);
    });

    it("Enregistre la civilité, le prénom, le nom et le téléphone", async () => {
      const userBefore = await findUser();
      const infos = { civility: "Monsieur", prenom: "Camille", nom: "Martin", telephone: "0607080910" };

      const response = await app.requestAsUser(userEmail, "put", "/api/v1/profile/user", infos);

      expect(response.status).toBe(200);
      expect(await findUser()).toStrictEqual({ ...userBefore, ...infos });
    });

    it.each([
      ["email seul", { email: "autre@example.org" }],
      ["email avec d'autres champs", { nom: "Martin", telephone: "0607080910", email: "autre@example.org" }],
      ["email identique à l'adresse actuelle", { email: userEmail }],
      ["organisation_id", { nom: "Martin", organisation_id: id(2) }],
      ["organisation_role", { nom: "Martin", organisation_role: "admin" }],
      ["account_status", { nom: "Martin", account_status: "PENDING_ADMIN_VALIDATION" }],
    ])("Refuse un champ non prévu : %s", async (_, body) => {
      const userBefore = await findUser();

      const response = await app.requestAsUser(userEmail, "put", "/api/v1/profile/user", body);

      expect.soft(response.status).toBe(400);
      expect(await findUser()).toStrictEqual(userBefore);
    });
  });

  describe("PUT /api/v1/profile/cgu/accept/:version - acceptation des CGU", () => {
    it("Erreur si non authentifié", async () => {
      const response = await httpClient.put("/api/v1/profile/cgu/accept/v0.2");

      expectUnauthorizedError(response);
    });

    it("Enregistre la version acceptée sans modifier le reste du compte", async () => {
      const userBefore = await findUser();

      const response = await app.requestAsUser(userEmail, "put", "/api/v1/profile/cgu/accept/v0.2");

      expect(response.status).toBe(200);
      expect(await findUser()).toStrictEqual({ ...userBefore, has_accept_cgu_version: "v0.2" });
    });
  });
});
