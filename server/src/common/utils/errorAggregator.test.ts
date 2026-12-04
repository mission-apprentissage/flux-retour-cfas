import { captureException } from "@sentry/node";
import { describe, it, expect, vi, beforeEach } from "vitest";

import { createErrorAggregator } from "./errorAggregator";

const scope = {
  setTag: vi.fn(),
  setFingerprint: vi.fn(),
  setContext: vi.fn(),
  getScopeData: vi.fn(() => ({ tags: {} as Record<string, string> })),
};

vi.mock("@sentry/node", () => ({
  captureException: vi.fn(),
  withScope: vi.fn((cb: (s: typeof scope) => void) => cb(scope)),
}));

beforeEach(() => {
  vi.mocked(captureException).mockClear();
  scope.setFingerprint.mockClear();
  scope.setContext.mockClear();
  scope.setTag.mockClear();
  scope.getScopeData.mockReturnValue({ tags: {} });
});

function contextOf(call = 0) {
  return scope.setContext.mock.calls[call][1] as Record<string, unknown>;
}

// La normalisation des clés de cause est testée dans shared/observability/sentryPolicy.test.ts.

describe("createErrorAggregator", () => {
  it("pose son nom en tag job hors d'un job", () => {
    const agg = createErrorAggregator("process-ingestion");
    agg.record(new Error("boom"));
    agg.flush();

    expect(scope.setTag).toHaveBeenCalledWith("job", "process-ingestion");
  });

  // Le nom du job, et non celui de l'agrégateur, donne le niveau d'alerte via JOB_META.
  it("garde le tag job posé par job-processor", () => {
    scope.getScopeData.mockReturnValue({ tags: { job: "hydrate:effectifs-formation-niveaux" } });
    const agg = createErrorAggregator("hydrate-effectifs-formations-niveaux");
    agg.record(new Error("boom"));
    agg.flush();

    expect(scope.setTag).not.toHaveBeenCalledWith("job", expect.anything());
    expect(scope.setFingerprint).toHaveBeenCalledWith(["job-error-summary", "hydrate-effectifs-formations-niveaux"]);
  });

  it("n'émet rien sans échec", () => {
    const agg = createErrorAggregator("job");
    agg.ok(100);
    agg.flush();
    expect(captureException).not.toHaveBeenCalled();
  });

  it("émet une capture unique pour N échecs de même forme", () => {
    const agg = createErrorAggregator("job");
    for (let i = 0; i < 50; i++) {
      agg.record(new Error(`effectif ${i} invalide`));
    }
    agg.ok(950);
    agg.flush();

    expect(captureException).toHaveBeenCalledOnce();
    const ctx = contextOf();
    expect(ctx.failed).toBe(50);
    expect(ctx.processed).toBe(1000);
    expect(ctx.distinctCauses).toBe(1);
    expect(ctx.topCauses).toEqual(["50 × Error: effectif <n> invalide"]);
  });

  it("distingue les causes de formes différentes", () => {
    const agg = createErrorAggregator("job");
    agg.record(new Error("mongo indisponible"));
    agg.record(new Error("siret invalide"));
    agg.record(new Error("siret invalide"));
    agg.flush();

    const ctx = contextOf();
    expect(ctx.distinctCauses).toBe(2);
    expect(ctx.topCauses).toEqual(["2 × Error: siret invalide", "1 × Error: mongo indisponible"]);
  });

  it("garde un fingerprint stable entre deux exécutions à compteurs différents", () => {
    const a = createErrorAggregator("job");
    a.record(new Error("x"));
    a.flush();
    const b = createErrorAggregator("job");
    b.record(new Error("y"));
    b.record(new Error("z"));
    b.flush();

    expect(scope.setFingerprint.mock.calls[0][0]).toEqual(scope.setFingerprint.mock.calls[1][0]);
  });

  it("rattache un échec représentatif comme cause", () => {
    const agg = createErrorAggregator("job");
    const sample = new Error("mongo indisponible");
    agg.record(sample);
    agg.flush();

    expect(vi.mocked(captureException).mock.calls[0][0]).toMatchObject({ cause: sample });
  });

  it("remet les compteurs à zéro après flush", () => {
    const agg = createErrorAggregator("job");
    agg.record(new Error("x"));
    agg.flush();
    expect(agg.failed).toBe(0);
    expect(agg.processed).toBe(0);
  });

  it("finish lève sans capturer au-delà du seuil", () => {
    const agg = createErrorAggregator("job", { failureRateThreshold: 0.5 });
    agg.record(new Error("x"));
    agg.record(new Error("y"));
    agg.ok();

    expect(() => agg.finish()).toThrow("[job]");
    expect(captureException).not.toHaveBeenCalled();
  });

  it("finish capture sans lever en deçà du seuil", () => {
    const agg = createErrorAggregator("job", { failureRateThreshold: 0.5 });
    agg.record(new Error("x"));
    agg.ok(99);

    expect(() => agg.finish()).not.toThrow();
    expect(captureException).toHaveBeenCalledOnce();
  });

  it("accepte une valeur qui n'est pas une Error", () => {
    const agg = createErrorAggregator("job");
    agg.record("cassé");
    agg.flush();
    expect(captureException).toHaveBeenCalledOnce();
  });
});
