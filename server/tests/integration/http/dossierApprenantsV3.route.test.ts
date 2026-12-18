import { randomUUID } from "node:crypto";

import { AxiosInstance } from "axiosist";
import type { IOrganisme } from "shared/models";
import { it, expect, describe, beforeEach, vi, afterEach } from "vitest";

import logger from "@/common/logger";
import * as collections from "@/common/model/collections";
import { organismesDb } from "@/common/model/collections";
import { hashApiKey } from "@/common/utils/cryptoUtils";
import { createRandomOrganisme, createRandomDossierApprenantApiInputV3 } from "@tests/data/randomizedSample";
import { useMongo } from "@tests/jest/setupMongo";
import { initTestApp, testDoc } from "@tests/utils/testUtils";

const API_ENDPOINT_URL = "/api/v3/dossiers-apprenants";
let httpClient: AxiosInstance;

const uai = "0802004U";
const siret = "77937827200016";
const api_key = randomUUID();

describe("Dossier Apprenants Route V3", () => {
  useMongo();
  let randomOrganisme: ReturnType<typeof createRandomOrganisme>;
  beforeEach(async () => {
    const app = await initTestApp();
    randomOrganisme = createRandomOrganisme({ uai, siret, api_key_hash: hashApiKey(api_key) });
    await organismesDb().insertOne(testDoc<IOrganisme>(randomOrganisme));
    httpClient = app.httpClient;
  });

  describe("POST v3/dossiers-apprenants", () => {
    it("Vérifie que les données additionnelles ne mettent pas l'API en erreur", async () => {
      const dossier = {
        ...createRandomDossierApprenantApiInputV3({
          etablissement_formateur_uai: uai,
          etablissement_formateur_siret: siret,
        }),
        bidule: "blabla",
      };

      const response = await httpClient.post(`${API_ENDPOINT_URL}`, [dossier], {
        headers: {
          Authorization: `Bearer ${api_key}`,
        },
      });
      expect(response.status).toBe(200);
    });

    it("répond toujours avec les lignes mises en file, sans identifiant d'import", async () => {
      const dossier = createRandomDossierApprenantApiInputV3({
        etablissement_formateur_uai: uai,
        etablissement_formateur_siret: siret,
      });

      const response = await httpClient.post(`${API_ENDPOINT_URL}`, [dossier], {
        headers: { Authorization: `Bearer ${api_key}` },
      });

      expect(response.status).toBe(200);
      expect(response.data).toMatchObject({ status: "OK", message: "Queued" });
      expect(response.data.data).toHaveLength(1);
      expect(response.data).not.toHaveProperty("upload_id");
      expect(response.data.data[0]).not.toHaveProperty("upload_id");
    });

    it("garde la limite de 2 000 lignes de l'API ERP", async () => {
      const response = await httpClient.post(
        `${API_ENDPOINT_URL}`,
        Array.from({ length: 2001 }, () => ({})),
        { headers: { Authorization: `Bearer ${api_key}` } }
      );

      expect(response.status).toBe(400);
      expect(JSON.stringify(response.data)).toContain("less than or equal to 2000 items");
    });

    it("répond 500 sans divulguer le message interne quand l'écriture Mongo échoue", async () => {
      vi.spyOn(collections, "effectifsQueueDb").mockReturnValue({
        insertOne: () => Promise.reject(new Error("mongo indisponible")),
        insertMany: () => Promise.reject(new Error("mongo indisponible")),
      } as never);

      const dossier = createRandomDossierApprenantApiInputV3({
        etablissement_formateur_uai: uai,
        etablissement_formateur_siret: siret,
      });

      const response = await httpClient.post(`${API_ENDPOINT_URL}`, [dossier], {
        headers: { Authorization: `Bearer ${api_key}` },
      });

      expect(response.status).toBe(500);
      expect(response.data.message).not.toContain("mongo indisponible");
    });
  });

  describe("journaux d'authentification", () => {
    const LOG_LEVELS = ["trace", "debug", "info", "warn", "error", "fatal"] as const;
    const journaux = () =>
      LOG_LEVELS.flatMap((level) => vi.mocked(logger[level]).mock.calls.map((args) => JSON.stringify(args))).join("\n");

    beforeEach(() => {
      for (const level of LOG_LEVELS) {
        vi.spyOn(logger, level);
      }
    });

    it("n'écrit pas la clé API dans les journaux d'une transmission acceptée", async () => {
      const dossier = createRandomDossierApprenantApiInputV3({
        etablissement_formateur_uai: uai,
        etablissement_formateur_siret: siret,
      });

      const response = await httpClient.post(API_ENDPOINT_URL, [dossier], {
        headers: { Authorization: `Bearer ${api_key}` },
      });

      expect(response.status).toBe(200);
      await vi.waitFor(() => expect(journaux()).toContain("request completed"));
      expect(journaux()).not.toContain(api_key);
    });

    it("journalise une clé API refusée par ses 4 derniers caractères seulement", async () => {
      const cleInconnue = randomUUID();

      const response = await httpClient.post(API_ENDPOINT_URL, [], {
        headers: { Authorization: `Bearer ${cleInconnue}` },
      });

      expect(response.status).toBe(403);
      await vi.waitFor(() => expect(journaux()).toContain("request failed"));
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ api_key_suffix: cleInconnue.slice(-4), api_key_length: cleInconnue.length }),
        "Cannot find organisme from api_key"
      );
      expect(journaux()).not.toContain(cleInconnue.slice(0, -4));
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });
});
