import { ObjectId } from "mongodb";
import type { IUsersMigration } from "shared/models/data/usersMigration.model";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { sendStoredEmail } from "@/common/actions/emails.actions";
import { usersMigrationDb } from "@/common/model/collections";
import { getEmailInfos } from "@/common/services/mailer/mailer";
import { useMongo } from "@tests/jest/setupMongo";
import { id, testPasswordHash } from "@tests/utils/testUtils";

const sendEmailMessage = vi.fn();

vi.mock("@/services", () => ({
  mailer: { sendEmailMessage: (...args: unknown[]) => sendEmailMessage(...args) },
}));

const EMAIL = "agent@tdb.local";

describe("sendStoredEmail", () => {
  useMongo();

  beforeEach(async () => {
    await usersMigrationDb().insertOne({
      _id: new ObjectId(id(1)),
      account_status: "CONFIRMED",
      password_updated_at: new Date(),
      connection_history: [],
      emails: [],
      created_at: new Date(),
      civility: "Madame",
      nom: "Dupont",
      prenom: "Jeanne",
      fonction: "Conseillère",
      email: EMAIL,
      telephone: "",
      password: testPasswordHash,
      has_accept_cgu_version: "v0.1",
      organisation_id: new ObjectId(id(2)),
    } satisfies IUsersMigration);
  });

  it("enregistre l'échec d'envoi au format du schéma sans faire échouer l'appelant", async () => {
    sendEmailMessage.mockRejectedValue(new Error("Connection timeout"));
    const template = getEmailInfos("confirmation_cfa", { recipient: { prenom: "Jeanne" }, cfaName: "CFA Test" });

    await expect(sendStoredEmail(EMAIL, "confirmation_cfa", template.data, template)).resolves.toBeUndefined();

    const user = await usersMigrationDb().findOne({ email: EMAIL });
    expect(user?.emails?.[0]?.error).toEqual([{ type: "fatal", message: "Connection timeout" }]);
  });
});
