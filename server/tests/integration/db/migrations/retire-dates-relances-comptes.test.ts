import { ObjectId } from "bson";
import { describe, expect, it } from "vitest";

import { usersMigrationDb } from "@/common/model/collections";
import { up } from "@/db/migrations/20261208120000-retire-dates-relances-comptes";
import { useMongo } from "@tests/jest/setupMongo";
import { testPasswordHash } from "@tests/utils/testUtils";

useMongo();

const insererCompte = async (email: string, relances: Record<string, Date>) => {
  const _id = new ObjectId();
  await usersMigrationDb().insertOne(
    {
      _id,
      email,
      password: testPasswordHash,
      nom: "Dupont",
      prenom: "Jean",
      organisation_id: new ObjectId(),
      account_status: "CONFIRMED",
      connection_history: [],
      emails: [],
      created_at: new Date(),
      ...relances,
    },
    { bypassDocumentValidation: true }
  );
  return _id;
};

const compte = async (_id: ObjectId) => usersMigrationDb().findOne({ _id });

describe("migration retire-dates-relances-comptes", () => {
  it("retire les dates de relance et laisse le reste du compte", async () => {
    const date = new Date("2023-12-01");
    const avecDeux = await insererCompte("a@cfa-exemple.fr", {
      reminder_missing_data_sent_date: date,
      reminder_missing_configuration_and_data_sent_date: date,
    });
    const avecUne = await insererCompte("b@cfa-exemple.fr", { reminder_missing_data_sent_date: date });
    const sans = await insererCompte("c@cfa-exemple.fr", {});

    await up();
    await up();

    for (const _id of [avecDeux, avecUne, sans]) {
      const doc = await compte(_id);
      expect(doc).not.toHaveProperty("reminder_missing_data_sent_date");
      expect(doc).not.toHaveProperty("reminder_missing_configuration_and_data_sent_date");
      expect(doc?.nom).toBe("Dupont");
    }
  });
});
