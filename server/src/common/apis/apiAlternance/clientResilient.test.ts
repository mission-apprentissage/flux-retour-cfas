import { ApiError } from "api-alternance-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { reportDependencyHealth } from "@/common/services/sentry/reportOnce";

import {
  ApiAlternanceClient,
  ApiAlternanceIndisponibleError,
  estApiAlternanceIndisponible,
  estErreurApiAlternance,
  estLimiteDeDebit,
  type ApiAlternanceClientOptions,
} from "./clientResilient";

vi.mock("@/common/services/sentry/reportOnce", () => ({ reportDependencyHealth: vi.fn() }));

const CERTIFICATION = "/certification/v1" as const;
const DEPARTEMENTS = "/geographie/v1/departement" as const;

const json = (corps: unknown, status = 200, entetes: Record<string, string> = {}) =>
  new Response(JSON.stringify(corps), { status, headers: { "content-type": "application/json", ...entetes } });

/** Réponse de la limite nginx d'api-alternance : pas de corps JSON, pas de Retry-After. */
const limiteNginx = () =>
  new Response("<html>429 Too Many Requests</html>", {
    status: 429,
    statusText: "Too Many Requests",
    headers: { "content-type": "text/html" },
  });

const erreurReseau = (code: string) =>
  Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error(code), { code }) });

const cfd = (code: string) => ({ querystring: { "identifiant.cfd": code } });

function creerClient(options: Partial<ApiAlternanceClientOptions> = {}) {
  let horloge = 1_000_000;
  const attentes: number[] = [];
  const client = new ApiAlternanceClient({
    endpoint: "https://api.test/api",
    key: "cle-de-test",
    debit: 1_000,
    limiteur: (appel) => appel(),
    attendre: async (ms) => {
      attentes.push(ms);
      horloge += ms;
    },
    maintenant: () => horloge,
    aleatoire: () => 0,
    ...options,
  });
  return { client, attentes, avancer: (ms: number) => (horloge += ms) };
}

describe("ApiAlternanceClient", () => {
  const fetchSimule = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchSimule);
  });

  afterEach(() => {
    fetchSimule.mockReset();
    vi.mocked(reportDependencyHealth).mockClear();
    vi.unstubAllGlobals();
  });

  describe("regroupement et mémoire", () => {
    it("n'envoie qu'une requête pour cent demandes identiques simultanées", async () => {
      const { client } = creerClient();
      fetchSimule.mockImplementation(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        return json([{ code: "50033610" }]);
      });

      const resultats = await Promise.all(
        Array.from({ length: 100 }, () => client.get(CERTIFICATION, cfd("50033610")))
      );

      expect(fetchSimule).toHaveBeenCalledTimes(1);
      expect(resultats).toHaveLength(100);
      expect(resultats.every((r) => JSON.stringify(r) === '[{"code":"50033610"}]')).toBe(true);
      (resultats[1] as unknown as { code: string }[])[0].code = "modifié";
      expect((resultats[2] as unknown as { code: string }[])[0].code).toBe("50033610");
    });

    it("distingue des requêtes aux paramètres différents, quel que soit l'ordre des clés", async () => {
      const { client } = creerClient();
      fetchSimule.mockImplementation(async () => json([]));

      await Promise.all([
        client.get(CERTIFICATION, { querystring: { "identifiant.cfd": "A", "identifiant.rncp": "B" } }),
        client.get(CERTIFICATION, { querystring: { "identifiant.rncp": "B", "identifiant.cfd": "A" } }),
        client.get(CERTIFICATION, cfd("C")),
      ]);

      expect(fetchSimule).toHaveBeenCalledTimes(2);
    });

    it("garde une recherche unitaire en mémoire une heure", async () => {
      const { client, avancer } = creerClient();
      fetchSimule.mockImplementation(async () => json([]));

      await client.get(CERTIFICATION, cfd("50033610"));
      await client.get(CERTIFICATION, cfd("50033610"));
      expect(fetchSimule).toHaveBeenCalledTimes(1);

      avancer(60 * 60_000 + 1);
      await client.get(CERTIFICATION, cfd("50033610"));
      expect(fetchSimule).toHaveBeenCalledTimes(2);
    });

    it("ne garde en mémoire ni un échec ni une liste", async () => {
      const { client } = creerClient();
      fetchSimule.mockResolvedValueOnce(json({ message: "invalide" }, 400));
      fetchSimule.mockImplementation(async () => json([]));

      await expect(client.get(CERTIFICATION, cfd("X"))).rejects.toBeInstanceOf(ApiError);
      await client.get(CERTIFICATION, cfd("X"));
      await client.get(DEPARTEMENTS, {});
      await client.get(DEPARTEMENTS, {});

      expect(fetchSimule).toHaveBeenCalledTimes(4);
    });

    it("borne la durée des recherches unitaires et laisse les listes sans borne", async () => {
      const { client } = creerClient();
      fetchSimule.mockImplementation(async () => json([]));

      await client.get(CERTIFICATION, cfd("50033610"));
      await client.get(DEPARTEMENTS, {});

      expect(fetchSimule.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
      expect(fetchSimule.mock.calls[1][1]?.signal).toBeUndefined();
    });
  });

  describe("nouveaux essais", () => {
    it("retente un 429 de nginx puis rend la réponse", async () => {
      const { client, attentes } = creerClient();
      fetchSimule.mockResolvedValueOnce(limiteNginx()).mockResolvedValueOnce(json(["ok"]));

      await expect(client.get(CERTIFICATION, cfd("A"))).resolves.toEqual(["ok"]);
      expect(attentes).toEqual([1_000]);
    });

    it("respecte le Retry-After, en secondes ou en date, plafonné à 10 s", async () => {
      const { client, attentes } = creerClient();
      fetchSimule
        .mockResolvedValueOnce(json({}, 503, { "retry-after": new Date(1_000_000 + 7_000).toUTCString() }))
        .mockResolvedValueOnce(json({}, 429, { "retry-after": "3600" }))
        .mockResolvedValueOnce(json(["ok"]));

      await client.get(CERTIFICATION, cfd("A"));
      expect(attentes).toEqual([7_000, 10_000]);
    });

    it("retente une connexion fermée par api-alternance", async () => {
      const { client } = creerClient();
      fetchSimule.mockRejectedValueOnce(erreurReseau("UND_ERR_SOCKET")).mockResolvedValueOnce(json(["ok"]));

      await expect(client.get(CERTIFICATION, cfd("A"))).resolves.toEqual(["ok"]);
    });

    it("ne retente ni un 400 ni un 404", async () => {
      const { client } = creerClient();
      fetchSimule.mockResolvedValueOnce(json({}, 400)).mockResolvedValueOnce(json({}, 404));

      await expect(client.get(CERTIFICATION, cfd("A"))).rejects.toMatchObject({ context: { statusCode: 400 } });
      await expect(client.get(CERTIFICATION, cfd("B"))).rejects.toMatchObject({ context: { statusCode: 404 } });
      expect(fetchSimule).toHaveBeenCalledTimes(2);
    });

    it("abandonne après trois essais en signalant l'indisponibilité et sa cause", async () => {
      const { client, attentes } = creerClient();
      fetchSimule.mockImplementation(async () => json({}, 503));

      const erreur = await client.get(CERTIFICATION, cfd("A")).catch((e) => e);

      expect(fetchSimule).toHaveBeenCalledTimes(3);
      expect(attentes).toEqual([1_000, 4_000]);
      expect(erreur).toBeInstanceOf(ApiAlternanceIndisponibleError);
      expect(erreur.statut).toBe(503);
      expect(erreur.cause).toBeInstanceOf(ApiError);
      expect(estApiAlternanceIndisponible(new Error("enveloppe", { cause: erreur }))).toBe(true);
    });

    it.each([
      ["une connexion qui n'aboutit pas", erreurReseau("UND_ERR_CONNECT_TIMEOUT")],
      ["une réponse qui n'arrive pas", erreurReseau("UND_ERR_HEADERS_TIMEOUT")],
      [
        "une recherche qui dépasse son délai",
        new DOMException("The operation was aborted due to timeout", "TimeoutError"),
      ],
    ])("ne retente pas %s, pour ne pas multiplier l'attente", async (_cas, echec) => {
      const { client } = creerClient();
      fetchSimule.mockRejectedValue(echec);

      await expect(client.get(CERTIFICATION, cfd("A"))).rejects.toBeInstanceOf(ApiAlternanceIndisponibleError);
      expect(fetchSimule).toHaveBeenCalledTimes(1);
    });

    it("laisse passer une erreur étrangère à api-alternance, sans nouvel essai", async () => {
      const { client } = creerClient();
      const etrangere = new Error("inattendue");
      fetchSimule.mockRejectedValue(etrangere);

      await expect(client.get(CERTIFICATION, cfd("A"))).rejects.toBe(etrangere);
      expect(fetchSimule).toHaveBeenCalledTimes(1);
      expect(estErreurApiAlternance(etrangere)).toBe(false);
      expect(estErreurApiAlternance(new Error("enveloppe", { cause: erreurReseau("ECONNRESET") }))).toBe(true);
    });
  });

  describe("disjoncteur", () => {
    const indisponible = async (client: ApiAlternanceClient, code: string) =>
      client.get(CERTIFICATION, cfd(code)).catch((e) => e);

    it("s'ouvre après cinq indisponibilités, coupe les appels, puis se referme après un essai réussi", async () => {
      const { client, avancer } = creerClient();
      fetchSimule.mockRejectedValue(erreurReseau("UND_ERR_CONNECT_TIMEOUT"));

      for (const code of ["A", "B", "C", "D"]) await indisponible(client, code);
      expect(client.disjoncteurOuvert).toBe(false);
      await indisponible(client, "E");
      expect(client.disjoncteurOuvert).toBe(true);
      expect(reportDependencyHealth).toHaveBeenLastCalledWith(
        "api-alternance:disjoncteur",
        false,
        expect.anything(),
        expect.objectContaining({ tier: "jour", errorKind: "upstream", upstream: "api-alternance" })
      );

      const appelsAvantCoupure = fetchSimule.mock.calls.length;
      await expect(client.get(CERTIFICATION, cfd("F"))).rejects.toBeInstanceOf(ApiAlternanceIndisponibleError);
      expect(fetchSimule.mock.calls.length).toBe(appelsAvantCoupure);

      avancer(15_000);
      fetchSimule.mockReset();
      fetchSimule.mockResolvedValue(json(["ok"]));
      await expect(client.get(CERTIFICATION, cfd("G"))).resolves.toEqual(["ok"]);
      expect(client.disjoncteurOuvert).toBe(false);
      expect(reportDependencyHealth).toHaveBeenLastCalledWith("api-alternance:disjoncteur", true);
    });

    it("classe en limite de débit une ouverture due aux 429", async () => {
      const { client } = creerClient();
      fetchSimule.mockImplementation(async () => limiteNginx());

      for (const code of ["A", "B", "C", "D", "E"]) await indisponible(client, code);

      expect(reportDependencyHealth).toHaveBeenLastCalledWith(
        "api-alternance:disjoncteur",
        false,
        expect.anything(),
        expect.objectContaining({ errorKind: "rate-limit" })
      );
    });

    it("recoupe 15 s quand l'appel d'essai échoue, sans le retenter", async () => {
      const { client, avancer } = creerClient();
      fetchSimule.mockRejectedValue(erreurReseau("UND_ERR_CONNECT_TIMEOUT"));
      for (const code of ["A", "B", "C", "D", "E"]) await indisponible(client, code);

      avancer(15_000);
      const avantEssai = fetchSimule.mock.calls.length;
      await expect(client.get(CERTIFICATION, cfd("F"))).rejects.toBeInstanceOf(ApiAlternanceIndisponibleError);
      expect(fetchSimule.mock.calls.length).toBe(avantEssai + 1);

      avancer(14_999);
      await expect(client.get(CERTIFICATION, cfd("G"))).rejects.toBeInstanceOf(ApiAlternanceIndisponibleError);
      expect(fetchSimule.mock.calls.length).toBe(avantEssai + 1);

      avancer(1);
      fetchSimule.mockResolvedValue(json(["ok"]));
      await expect(client.get(CERTIFICATION, cfd("H"))).resolves.toEqual(["ok"]);
    });

    it("laisse place à un nouvel essai quand le précédent reste 30 s sans réponse", async () => {
      const { client, avancer } = creerClient();
      fetchSimule.mockRejectedValue(erreurReseau("UND_ERR_CONNECT_TIMEOUT"));
      for (const code of ["A", "B", "C", "D", "E"]) await indisponible(client, code);

      avancer(15_000);
      fetchSimule.mockImplementationOnce(() => new Promise<Response>(() => {}));
      void client.get(CERTIFICATION, cfd("F")).catch(() => {});
      await expect(client.get(CERTIFICATION, cfd("G"))).rejects.toBeInstanceOf(ApiAlternanceIndisponibleError);

      avancer(30_000);
      fetchSimule.mockResolvedValue(json(["ok"]));
      await expect(client.get(CERTIFICATION, cfd("H"))).resolves.toEqual(["ok"]);
      expect(client.disjoncteurOuvert).toBe(false);
    });

    it.each([
      ["pleine", new Error("Number of requests reached it's maximum 5000")],
      ["trop longue", "Timed out after 600000 ms."],
    ])("n'impute pas à api-alternance une file d'attente locale %s", async (_cas, rejet) => {
      let sature = false;
      const { client } = creerClient({
        limiteur: (appel) => (sature ? Promise.reject(rejet) : appel()),
      });
      fetchSimule.mockImplementation(async () => limiteNginx());
      for (const code of ["A", "B", "C", "D"]) await indisponible(client, code);

      sature = true;
      const erreur = await indisponible(client, "X");
      expect(erreur).not.toBeInstanceOf(ApiAlternanceIndisponibleError);
      expect(erreur.message).toBe("api-alternance : file d'attente locale saturée");
      expect(client.disjoncteurOuvert).toBe(false);

      sature = false;
      await indisponible(client, "E");
      expect(client.disjoncteurOuvert).toBe(true);
    });

    it("ne compte ni ne remet à zéro les échecs sur une erreur étrangère à api-alternance", async () => {
      const { client } = creerClient();
      fetchSimule.mockRejectedValue(erreurReseau("UND_ERR_CONNECT_TIMEOUT"));
      for (const code of ["A", "B", "C", "D"]) await indisponible(client, code);

      fetchSimule.mockRejectedValueOnce(new Error("inattendue"));
      await indisponible(client, "X");
      expect(client.disjoncteurOuvert).toBe(false);

      await indisponible(client, "E");
      expect(client.disjoncteurOuvert).toBe(true);
    });

    it("classe en limite de débit les appels refusés pendant une coupure due aux 429", async () => {
      const { client } = creerClient();
      fetchSimule.mockImplementation(async () => limiteNginx());
      for (const code of ["A", "B", "C", "D", "E"]) await indisponible(client, code);

      const refus = await indisponible(client, "F");
      expect(refus.message).toContain("appel non tenté");
      expect(estLimiteDeDebit(refus)).toBe(true);
    });

    it("ne laisse que l'appel d'essai décider de recouper", async () => {
      const { client, avancer } = creerClient();
      fetchSimule.mockRejectedValue(erreurReseau("UND_ERR_CONNECT_TIMEOUT"));
      for (const code of ["A", "B", "C", "D"]) await indisponible(client, code);

      let rejeterAncien: (raison: unknown) => void = () => {};
      fetchSimule.mockImplementationOnce(() => new Promise<Response>((_, reject) => (rejeterAncien = reject)));
      const ancien = indisponible(client, "ANCIEN");
      await indisponible(client, "E");
      expect(client.disjoncteurOuvert).toBe(true);

      avancer(15_000);
      fetchSimule.mockImplementationOnce(() => new Promise<Response>(() => {}));
      void client.get(CERTIFICATION, cfd("ESSAI")).catch(() => {});
      rejeterAncien(erreurReseau("UND_ERR_CONNECT_TIMEOUT"));
      await ancien;

      avancer(15_000);
      const avant = fetchSimule.mock.calls.length;
      await expect(client.get(CERTIFICATION, cfd("F"))).rejects.toBeInstanceOf(ApiAlternanceIndisponibleError);
      expect(fetchSimule.mock.calls.length).toBe(avant);
    });

    it("ne compte pas un refus de l'API comme une indisponibilité", async () => {
      const { client } = creerClient();
      fetchSimule.mockRejectedValue(erreurReseau("UND_ERR_CONNECT_TIMEOUT"));
      for (const code of ["A", "B", "C", "D"]) await indisponible(client, code);

      fetchSimule.mockResolvedValueOnce(json({}, 400));
      await indisponible(client, "E");
      await indisponible(client, "F");

      expect(client.disjoncteurOuvert).toBe(false);
    });
  });

  describe("attente du retour d'api-alternance (processus de traitement)", () => {
    const SIX_HEURES = 6 * 3_600_000;
    const echec = async (client: ApiAlternanceClient, code: string) =>
      client.get(CERTIFICATION, cfd(code)).catch((e) => e);

    it("confirme la panne, attend la reprise au lieu d'échouer, puis rend la réponse", async () => {
      const { client, attentes } = creerClient();
      client.attendreLesPannes(SIX_HEURES);
      for (let i = 0; i < 6; i++) fetchSimule.mockRejectedValueOnce(erreurReseau("UND_ERR_CONNECT_TIMEOUT"));
      fetchSimule.mockImplementation(async () => json(["ok"]));

      await expect(client.get(CERTIFICATION, cfd("A"))).resolves.toEqual(["ok"]);
      expect(fetchSimule).toHaveBeenCalledTimes(5 + 1 + 1);
      expect(attentes).toEqual([15_000, 15_000]);
      expect(client.disjoncteurOuvert).toBe(false);
    });

    it("rend la réponse d'une défaillance passagère sans attendre la coupure", async () => {
      const { client, attentes } = creerClient();
      client.attendreLesPannes(SIX_HEURES);
      fetchSimule.mockRejectedValueOnce(erreurReseau("UND_ERR_CONNECT_TIMEOUT"));
      fetchSimule.mockImplementation(async () => json(["ok"]));

      await expect(client.get(CERTIFICATION, cfd("A"))).resolves.toEqual(["ok"]);
      expect(attentes).toEqual([]);
    });

    it("abandonne une défaillance isolée après cinq séries quand le reste répond", async () => {
      const { client } = creerClient();
      client.attendreLesPannes(SIX_HEURES);
      fetchSimule.mockImplementation(async (url) =>
        String(url).includes("identifiant.cfd=A") ? Promise.reject(erreurReseau("ECONNRESET")) : json(["ok"])
      );

      let fini = false;
      const isole = client.get(CERTIFICATION, cfd("A")).finally(() => (fini = true));
      for (let i = 0; !fini; i++) await client.get(CERTIFICATION, cfd(`B${i}`)).catch(() => {});

      await expect(isole).rejects.toBeInstanceOf(ApiAlternanceIndisponibleError);
      expect(fetchSimule.mock.calls.filter(([url]) => String(url).includes("identifiant.cfd=A"))).toHaveLength(5 * 3);
      expect(client.disjoncteurOuvert).toBe(false);
    });

    it("n'attend plus passé le plafond, compté depuis le début de la panne", async () => {
      const { client, avancer } = creerClient();
      client.attendreLesPannes(60_000);
      fetchSimule.mockRejectedValue(erreurReseau("UND_ERR_CONNECT_TIMEOUT"));

      expect(await echec(client, "A")).toBeInstanceOf(ApiAlternanceIndisponibleError);
      expect(fetchSimule).toHaveBeenCalledTimes(5 + 4);

      avancer(1);
      const refus = await echec(client, "B");
      expect(refus.message).toContain("appel non tenté");
      expect(fetchSimule).toHaveBeenCalledTimes(5 + 4);
    });

    it("ne laisse partir que l'appel d'essai, et reprend les appels en attente quand il réussit", async () => {
      const { client, avancer } = creerClient({ attendre: () => new Promise(() => {}) });
      fetchSimule.mockRejectedValue(erreurReseau("UND_ERR_CONNECT_TIMEOUT"));
      for (const code of ["A", "B", "C", "D", "E"]) await echec(client, code);
      expect(client.disjoncteurOuvert).toBe(true);
      client.attendreLesPannes(SIX_HEURES);

      const enAttente = ["F", "G", "H"].map((code) => client.get(CERTIFICATION, cfd(code)));
      avancer(15_000);
      let repondre: (reponse: Response) => void = () => {};
      fetchSimule.mockImplementationOnce(() => new Promise<Response>((resolve) => (repondre = resolve)));
      fetchSimule.mockImplementation(async () => json(["ok"]));
      const essai = client.get(CERTIFICATION, cfd("ESSAI"));
      await vi.waitFor(() => expect(fetchSimule).toHaveBeenCalledTimes(5 + 1));

      repondre(json(["ok"]));
      await expect(essai).resolves.toEqual(["ok"]);
      await expect(Promise.all(enAttente)).resolves.toEqual([["ok"], ["ok"], ["ok"]]);
      expect(fetchSimule).toHaveBeenCalledTimes(5 + 1 + 3);
    });

    it("répond à la sonde sans passer par le disjoncteur, ni le modifier", async () => {
      const { client } = creerClient();
      fetchSimule.mockRejectedValue(erreurReseau("UND_ERR_CONNECT_TIMEOUT"));
      for (const code of ["A", "B", "C", "D", "E"]) await echec(client, code);

      await expect(client.repond()).resolves.toBe(false);
      fetchSimule.mockResolvedValueOnce(json({}, 503));
      await expect(client.repond()).resolves.toBe(false);
      fetchSimule.mockResolvedValueOnce(limiteNginx());
      await expect(client.repond()).resolves.toBe(false);
      fetchSimule.mockResolvedValueOnce(json({}, 500));
      await expect(client.repond()).resolves.toBe(true);
      fetchSimule.mockResolvedValueOnce(json({}, 403));
      await expect(client.repond()).resolves.toBe(true);
      fetchSimule.mockImplementation(async () => json({ name: "api", version: "1", env: "test" }));
      await expect(client.repond()).resolves.toBe(true);
      expect(String(fetchSimule.mock.lastCall?.[0])).toBe("https://api.test/api/healthcheck");
      expect(client.disjoncteurOuvert).toBe(true);
    });
  });

  describe("débit", () => {
    it("ne fait attendre aucun appel tant qu'api-alternance ne refuse rien pour limite de débit", async () => {
      let passagesAuLimiteur = 0;
      const { client, avancer } = creerClient({
        limiteur: (appel) => {
          passagesAuLimiteur++;
          return appel();
        },
      });
      fetchSimule.mockImplementation(async () => json([]));

      await Promise.all(["A", "B", "C"].map((code) => client.get(CERTIFICATION, cfd(code))));
      expect(passagesAuLimiteur).toBe(0);

      fetchSimule.mockResolvedValueOnce(limiteNginx());
      await client.get(CERTIFICATION, cfd("D"));
      expect(passagesAuLimiteur).toBe(1);
      expect(reportDependencyHealth).toHaveBeenCalledWith(
        "api-alternance:limite-de-debit",
        false,
        expect.anything(),
        expect.objectContaining({ tier: "jour", errorKind: "rate-limit", upstream: "api-alternance" })
      );

      avancer(10 * 60_000);
      await client.get(CERTIFICATION, cfd("E"));
      expect(passagesAuLimiteur).toBe(1);
      expect(reportDependencyHealth).toHaveBeenLastCalledWith("api-alternance:limite-de-debit", true);
    });

    it("après un refus pour limite de débit, plafonne le débit de ce processus", async () => {
      const client = new ApiAlternanceClient({
        endpoint: "https://api.test/api",
        key: "cle-de-test",
        debit: 5,
        attendre: async () => {},
      });
      const departs: number[] = [];
      fetchSimule.mockResolvedValueOnce(limiteNginx());
      fetchSimule.mockImplementation(async () => {
        departs.push(Date.now());
        return json([]);
      });

      await client.get(CERTIFICATION, cfd("Z"));
      await Promise.all(["A", "B", "C", "D", "E", "F"].map((code) => client.get(CERTIFICATION, cfd(code))));

      expect(departs).toHaveLength(7);
      expect(departs[6] - departs[0]).toBeGreaterThanOrEqual(900);
    });
  });
});
