import nock from "nock";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { creerSalleVisio, ErreurVisio, visioEstConfigure } from "@/common/services/visio/visio";
import config from "@/config";

const API = "https://visio.test";
const SALLE = {
  id: "5b3b2a3a-3f2e-4c71-9a54-0d1d7a8e9c10",
  slug: "tba-zcjl-amm",
  url: "https://visio.test/tba-zcjl-amm",
};
const configInitiale = { ...config.visio };

const raisonDe = async (appel: () => Promise<unknown>) => {
  try {
    await appel();
  } catch (erreur) {
    expect(erreur).toBeInstanceOf(ErreurVisio);
    return (erreur as ErreurVisio).raison;
  }
  throw new Error("Une erreur Visio était attendue");
};

describe("creerSalleVisio", () => {
  beforeAll(() => {
    nock.disableNetConnect();
  });

  afterAll(() => {
    nock.enableNetConnect();
  });

  beforeEach(() => {
    Object.assign(config.visio, { apiUrl: API, clientId: "client-test", clientSecret: "secret-test", timeoutMs: 500 });
  });

  afterEach(() => {
    nock.cleanAll();
    Object.assign(config.visio, configInitiale);
  });

  it("demande un jeton pour l'adresse de l'agent puis crée la salle avec ce jeton", async () => {
    let corpsDuJeton: Record<string, unknown> = {};
    let autorisation: string | undefined;
    nock(API)
      .post("/external-api/v1.0/application/token/", (corps) => {
        corpsDuJeton = corps;
        return true;
      })
      .reply(200, { access_token: "jeton-agent", token_type: "Bearer", expires_in: 3600, scope: "rooms:create" });
    nock(API)
      .post("/external-api/v1.0/rooms/")
      .reply(201, function () {
        autorisation = this.req.headers.authorization;
        return SALLE;
      });

    await expect(creerSalleVisio("agent@dreets.gouv.fr")).resolves.toEqual({ id: SALLE.id, lien: SALLE.url });

    expect(corpsDuJeton).toEqual({
      client_id: "client-test",
      client_secret: "secret-test",
      grant_type: "client_credentials",
      scope: "agent@dreets.gouv.fr",
    });
    expect(autorisation).toBe("Bearer jeton-agent");
  });

  it("accepte une adresse d'instance terminée par une barre oblique", async () => {
    config.visio.apiUrl = `${API}/`;
    nock(API).post("/external-api/v1.0/application/token/").reply(200, { access_token: "jeton" });
    nock(API).post("/external-api/v1.0/rooms/").reply(201, SALLE);

    await expect(creerSalleVisio("agent@dreets.gouv.fr")).resolves.toMatchObject({ lien: SALLE.url });
  });

  it("ne tente rien tant que l'instance, l'identifiant ou le secret manquent", async () => {
    for (const manquant of ["apiUrl", "clientId", "clientSecret"] as const) {
      Object.assign(config.visio, {
        ...configInitiale,
        apiUrl: API,
        clientId: "c",
        clientSecret: "s",
        [manquant]: undefined,
      });
      expect(visioEstConfigure()).toBe(false);
      expect(await raisonDe(() => creerSalleVisio("agent@dreets.gouv.fr"))).toBe("non_configure");
    }
    expect(nock.pendingMocks()).toEqual([]);
  });

  it.each([
    [403, { detail: "This application is not authorized for this email domain." }, "domaine_non_autorise"],
    [400, { detail: "User not found." }, "utilisateur_inconnu"],
    [400, { detail: "autre erreur" }, "indisponible"],
    [401, { detail: "Invalid credentials" }, "indisponible"],
    [500, {}, "indisponible"],
  ])("traduit la réponse %s du jeton en « %s » côté utilisateur", async (statut, corps, attendu) => {
    nock(API).post("/external-api/v1.0/application/token/").reply(statut, corps);

    expect(await raisonDe(() => creerSalleVisio("agent@dreets.gouv.fr"))).toBe(attendu);
  });

  it("signale l'indisponibilité quand la création de la salle est refusée", async () => {
    nock(API).post("/external-api/v1.0/application/token/").reply(200, { access_token: "jeton" });
    nock(API).post("/external-api/v1.0/rooms/").reply(403, { detail: "Insufficient scope" });

    expect(await raisonDe(() => creerSalleVisio("agent@dreets.gouv.fr"))).toBe("domaine_non_autorise");
  });

  it("signale l'indisponibilité en cas de coupure réseau ou de délai dépassé", async () => {
    nock(API).post("/external-api/v1.0/application/token/").replyWithError("connexion refusée");
    expect(await raisonDe(() => creerSalleVisio("agent@dreets.gouv.fr"))).toBe("indisponible");

    config.visio.timeoutMs = 50;
    nock(API).post("/external-api/v1.0/application/token/").delay(300).reply(200, { access_token: "jeton" });
    expect(await raisonDe(() => creerSalleVisio("agent@dreets.gouv.fr"))).toBe("indisponible");
  });

  it("refuse une réponse mal formée ou un lien qui n'est pas en https", async () => {
    nock(API).post("/external-api/v1.0/application/token/").reply(200, { pas_de_jeton: true });
    expect(await raisonDe(() => creerSalleVisio("agent@dreets.gouv.fr"))).toBe("indisponible");

    nock(API).post("/external-api/v1.0/application/token/").reply(200, { access_token: "jeton" });
    nock(API).post("/external-api/v1.0/rooms/").reply(201, { id: SALLE.id });
    expect(await raisonDe(() => creerSalleVisio("agent@dreets.gouv.fr"))).toBe("indisponible");

    nock(API).post("/external-api/v1.0/application/token/").reply(200, { access_token: "jeton" });
    nock(API)
      .post("/external-api/v1.0/rooms/")
      .reply(201, { ...SALLE, url: "http://visio.test/tba-zcjl-amm" });
    expect(await raisonDe(() => creerSalleVisio("agent@dreets.gouv.fr"))).toBe("indisponible");
  });
});
