import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getEffectifCertification } from "@/jobs/fiabilisation/certification/fiabilisation-certification";

import { apiAlternanceClient } from "./client";

describe("apiAlternanceClient", () => {
  const fetchSimule = vi.fn<typeof fetch>();

  beforeEach(() => {
    apiAlternanceClient.reinitialiser();
    vi.stubGlobal("fetch", fetchSimule);
  });

  afterEach(() => {
    fetchSimule.mockReset();
    vi.unstubAllGlobals();
  });

  it("ne pose qu'une fois chaque question quand cent dossiers de la même formation passent par V1 et V2", async () => {
    fetchSimule.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
    });
    const formation = { cfd: "50033611", rncp: "RNCP34314", date_entree: new Date("2025-09-01"), date_fin: null };

    await Promise.all(Array.from({ length: 200 }, () => getEffectifCertification(formation)));

    const urls = fetchSimule.mock.calls.map(([url]) => String(url).replace(/^https:\/\/[^/]+\/api/, ""));
    expect(urls.sort()).toEqual([
      "/certification/v1?identifiant.cfd=50033611",
      "/certification/v1?identifiant.cfd=50033611&identifiant.rncp=RNCP34314",
      "/certification/v1?identifiant.rncp=RNCP34314",
    ]);
  });
});
