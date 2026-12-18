import { AxiosInstance } from "axiosist";
import { ObjectId } from "mongodb";
import type { IUsersMigration } from "shared/models/data/usersMigration.model";
import { beforeEach, describe, expect, it } from "vitest";

import { usersMigrationDb } from "@/common/model/collections";
import { useMongo } from "@tests/jest/setupMongo";
import { initTestApp, testDoc } from "@tests/utils/testUtils";

let httpClient: AxiosInstance;

const insertUserWithEmail = async (token: string, templateName: string, payload?: unknown) => {
  await usersMigrationDb().insertOne(
    testDoc<IUsersMigration>({
      _id: new ObjectId(),
      email: "cfa@example.fr",
      emails: [{ token, templateName, ...(payload === undefined ? {} : { payload }), sendDates: [new Date()] }],
    }),
    { bypassDocumentValidation: true }
  );
};

describe("Route GET /api/emails/:token/preview", () => {
  useMongo();

  beforeEach(async () => {
    const app = await initTestApp();
    httpClient = app.httpClient;
  });

  it("affiche un email dont le gabarit existe", async () => {
    await insertUserWithEmail("token-actif", "activation_user", {
      recipient: { nom: "Martin", prenom: "Alex" },
      tdbEmail: "tdb@example.fr",
      activationToken: "jeton",
    });

    const response = await httpClient.get("/api/emails/token-actif/preview");

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain("text/html");
  });

  it("répond 404 pour un email dont le gabarit a été retiré", async () => {
    await insertUserWithEmail("token-retire", "reminder_missing_data", {
      recipient: { nom: "Martin", prenom: "Alex" },
    });

    const response = await httpClient.get("/api/emails/token-retire/preview");

    expect(response.status).toBe(404);
  });

  it("répond 404 quand la charge utile a été purgée", async () => {
    await insertUserWithEmail("sans-charge", "activation_user");

    const response = await httpClient.get("/api/emails/sans-charge/preview");

    expect(response.status).toBe(404);
  });

  it("répond 404 pour un jeton inconnu", async () => {
    const response = await httpClient.get("/api/emails/inconnu/preview");

    expect(response.status).toBe(404);
  });
});
