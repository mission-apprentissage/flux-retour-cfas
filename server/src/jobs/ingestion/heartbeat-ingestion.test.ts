import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiAlternanceClient } from "@/common/apis/apiAlternance/client";
import { effectifsQueueDb } from "@/common/model/collections";
import { reportDependencyHealth } from "@/common/services/sentry/reportOnce";
import config from "@/config";

import { heartbeatIngestion } from "./heartbeat-ingestion";

vi.mock("@/common/model/collections", () => ({ effectifsQueueDb: vi.fn() }));
vi.mock("@/common/services/sentry/reportOnce", () => ({ reportDependencyHealth: vi.fn() }));
vi.mock("@/common/apis/apiAlternance/client", () => ({ apiAlternanceClient: { repond: vi.fn() } }));

function queueReturning(docs: Array<{ created_at: Date }>, { traiteRecemment = false } = {}) {
  const chain = {
    find: vi.fn(() => chain),
    sort: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    toArray: vi.fn(async () => docs),
    findOne: vi.fn(async () => (traiteRecemment ? { _id: "x" } : null)),
  };
  vi.mocked(effectifsQueueDb).mockReturnValue(chain as never);
  return chain;
}

const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000);
const avancerDe = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  // Une file saine oublie toute panne vue par un test précédent.
  queueReturning([]);
  await heartbeatIngestion();
  vi.mocked(reportDependencyHealth).mockClear();
  vi.mocked(apiAlternanceClient.repond).mockReset().mockResolvedValue(true);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("heartbeatIngestion", () => {
  it("se tait quand la file est vide", async () => {
    queueReturning([]);

    await expect(heartbeatIngestion()).resolves.toBe(0);
    expect(reportDependencyHealth).toHaveBeenCalledWith("ingestion", true, expect.anything(), expect.anything());
  });

  // Sans trafic la nuit, un critère « rien traité depuis N minutes » alerterait à tort.
  it("se tait quand le plus vieux document est récent, sans regarder le débit", async () => {
    const chain = queueReturning([{ created_at: minutesAgo(5) }]);

    await expect(heartbeatIngestion()).resolves.toBe(0);
    expect(chain.findOne).not.toHaveBeenCalled();
  });

  it("se tait quand un gros lot attend depuis plus de 30 minutes mais que la file avance", async () => {
    const chain = queueReturning([{ created_at: minutesAgo(45) }], { traiteRecemment: true });

    await expect(heartbeatIngestion()).resolves.toBe(0);
    expect(chain.findOne).toHaveBeenCalledWith(
      { processed_at: { $gte: expect.any(Date) } },
      { projection: { _id: 1 } }
    );
    expect(reportDependencyHealth).toHaveBeenCalledWith("ingestion", true, expect.anything(), expect.anything());
  });

  it("signale quand la file attend depuis plus de 30 minutes et n'a rien traité depuis 15 minutes", async () => {
    queueReturning([{ created_at: minutesAgo(45) }]);

    await expect(heartbeatIngestion()).resolves.toBe(1);
    expect(reportDependencyHealth).toHaveBeenCalledWith(
      "ingestion",
      false,
      expect.objectContaining({ message: expect.stringContaining("45 minutes") }),
      expect.objectContaining({ tier: "oncall" })
    );
  });

  it("prévient de jour, sans réveiller l'astreinte, quand la file attend une api-alternance muette", async () => {
    queueReturning([{ created_at: minutesAgo(45) }]);
    vi.mocked(apiAlternanceClient.repond).mockResolvedValue(false);

    await expect(heartbeatIngestion()).resolves.toBe(1);
    expect(reportDependencyHealth).toHaveBeenCalledWith(
      "ingestion:attente-api-alternance",
      false,
      expect.objectContaining({ message: expect.stringContaining("api-alternance ne répond pas") }),
      expect.objectContaining({ tier: "jour", upstream: "api-alternance" })
    );
    expect(reportDependencyHealth).not.toHaveBeenCalledWith("ingestion", false, expect.anything(), expect.anything());
  });

  it("réveille l'astreinte quand la file n'avance plus alors qu'api-alternance répond", async () => {
    queueReturning([{ created_at: minutesAgo(45) }]);

    await expect(heartbeatIngestion()).resolves.toBe(1);
    expect(apiAlternanceClient.repond).toHaveBeenCalledTimes(1);
    expect(reportDependencyHealth).toHaveBeenCalledWith("ingestion:attente-api-alternance", true);
    expect(reportDependencyHealth).toHaveBeenCalledWith(
      "ingestion",
      false,
      expect.anything(),
      expect.objectContaining({ tier: "oncall" })
    );
  });

  it("réveille l'astreinte quand la panne dure plus longtemps que le plafond d'attente de la file", async () => {
    queueReturning([{ created_at: minutesAgo(45) }]);
    vi.mocked(apiAlternanceClient.repond).mockResolvedValue(false);
    await heartbeatIngestion();

    avancerDe(6 * 60 + 29);
    await heartbeatIngestion();
    expect(reportDependencyHealth).not.toHaveBeenCalledWith("ingestion", false, expect.anything(), expect.anything());

    avancerDe(2);
    await expect(heartbeatIngestion()).resolves.toBe(1);
    expect(reportDependencyHealth).toHaveBeenLastCalledWith(
      "ingestion",
      false,
      expect.anything(),
      expect.objectContaining({ tier: "oncall" })
    );
  });

  it("mesure la panne, pas l'âge du dossier : un retard antérieur à la panne n'écourte pas l'attente", async () => {
    queueReturning([{ created_at: minutesAgo(90) }]);
    vi.mocked(apiAlternanceClient.repond).mockResolvedValue(false);
    await heartbeatIngestion();

    avancerDe(5 * 60);
    await expect(heartbeatIngestion()).resolves.toBe(1);
    expect(reportDependencyHealth).toHaveBeenLastCalledWith(
      "ingestion:attente-api-alternance",
      false,
      expect.objectContaining({ message: expect.stringContaining("390 minutes") }),
      expect.objectContaining({ tier: "jour" })
    );
    expect(reportDependencyHealth).not.toHaveBeenCalledWith("ingestion", false, expect.anything(), expect.anything());
  });

  it("compte une nouvelle panne à partir de zéro quand api-alternance a répondu entre-temps", async () => {
    queueReturning([{ created_at: minutesAgo(45) }]);
    vi.mocked(apiAlternanceClient.repond).mockResolvedValue(false);
    await heartbeatIngestion();
    avancerDe(4 * 60);
    vi.mocked(apiAlternanceClient.repond).mockResolvedValueOnce(true);
    await heartbeatIngestion();

    avancerDe(4 * 60);
    vi.mocked(reportDependencyHealth).mockClear();
    await heartbeatIngestion();
    expect(reportDependencyHealth).toHaveBeenCalledWith(
      "ingestion:attente-api-alternance",
      false,
      expect.anything(),
      expect.objectContaining({ tier: "jour" })
    );
    expect(reportDependencyHealth).not.toHaveBeenCalledWith("ingestion", false, expect.anything(), expect.anything());
  });

  it("n'interroge pas api-alternance quand la file n'attend jamais (plafond à 0, recette et preprod)", async () => {
    const plafond = config.apiAlternance.attenteMaxHeures;
    config.apiAlternance.attenteMaxHeures = 0;
    try {
      queueReturning([{ created_at: minutesAgo(45) }]);
      vi.mocked(apiAlternanceClient.repond).mockResolvedValue(false);

      await expect(heartbeatIngestion()).resolves.toBe(1);
      expect(apiAlternanceClient.repond).not.toHaveBeenCalled();
      expect(reportDependencyHealth).toHaveBeenCalledWith(
        "ingestion",
        false,
        expect.anything(),
        expect.objectContaining({ tier: "oncall" })
      );
    } finally {
      config.apiAlternance.attenteMaxHeures = plafond;
    }
  });

  it("n'interroge pas api-alternance quand la file avance", async () => {
    queueReturning([{ created_at: minutesAgo(45) }], { traiteRecemment: true });

    await heartbeatIngestion();
    expect(apiAlternanceClient.repond).not.toHaveBeenCalled();
  });

  it("signale un retard de plus de 3 heures même si la file avance", async () => {
    queueReturning([{ created_at: minutesAgo(200) }], { traiteRecemment: true });

    await expect(heartbeatIngestion()).resolves.toBe(1);
  });

  it("interroge la file sur les documents non traités, du plus ancien au plus récent", async () => {
    const chain = queueReturning([]);
    await heartbeatIngestion();

    expect(chain.find).toHaveBeenCalledWith({ processed_at: { $exists: false } }, { projection: { created_at: 1 } });
    expect(chain.sort).toHaveBeenCalledWith({ created_at: 1 });
    expect(chain.limit).toHaveBeenCalledWith(1);
  });
});
