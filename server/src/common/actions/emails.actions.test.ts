import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getEmailInfos } from "@/common/services/mailer/mailer";
import config from "@/config";

import { sendStoredEmail } from "./emails.actions";

const { findOneAndUpdate, sendEmailMessage } = vi.hoisted(() => ({
  findOneAndUpdate: vi.fn(),
  sendEmailMessage: vi.fn(),
}));

vi.mock("@/common/model/collections", () => ({ usersMigrationDb: () => ({ findOneAndUpdate }) }));
vi.mock("@/services", () => ({ mailer: { sendEmailMessage } }));

const envoyer = (destinataire: string) => {
  const payload = { recipient: { prenom: "Jeanne" }, cfaName: "CFA Test" };
  return sendStoredEmail(destinataire, "confirmation_cfa", payload, getEmailInfos("confirmation_cfa", payload));
};

describe("sendStoredEmail", () => {
  const envInitial = config.env;

  beforeEach(() => {
    findOneAndUpdate.mockReset();
    sendEmailMessage.mockReset().mockResolvedValue("message-id");
  });

  afterEach(() => {
    config.env = envInitial;
  });

  it("n'enregistre ni n'envoie un email hors beta.gouv.fr en preprod", async () => {
    config.env = "preprod";

    await envoyer("jeanne@cfa-exemple.fr");

    expect(findOneAndUpdate).not.toHaveBeenCalled();
    expect(sendEmailMessage).not.toHaveBeenCalled();
  });

  it("envoie un email beta.gouv.fr en preprod", async () => {
    config.env = "preprod";

    await envoyer("jeanne@beta.gouv.fr");

    expect(sendEmailMessage).toHaveBeenCalledWith("jeanne@beta.gouv.fr", expect.anything(), undefined);
  });

  it.each(["production", "recette"])("envoie un email hors beta.gouv.fr en %s", async (env) => {
    config.env = env;

    await envoyer("jeanne@cfa-exemple.fr");

    expect(sendEmailMessage).toHaveBeenCalledWith("jeanne@cfa-exemple.fr", expect.anything(), undefined);
  });
});
