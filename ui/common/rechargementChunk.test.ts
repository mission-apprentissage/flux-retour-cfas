import { describe, expect, it, vi } from "vitest";

import { estChunkIntrouvable, rechargerSiChunkIntrouvable } from "./rechargementChunk";

const chunkLoadError = Object.assign(new Error("Loading chunk 3355 failed.\n(timeout: https://cfas/_next/x.js)"), {
  name: "ChunkLoadError",
});

function stockageEnMemoire(): Storage {
  const valeurs = new Map<string, string>();
  return {
    getItem: (cle: string) => valeurs.get(cle) ?? null,
    setItem: (cle: string, valeur: string) => void valeurs.set(cle, valeur),
  } as Storage;
}

describe("estChunkIntrouvable", () => {
  it("reconnaît un ChunkLoadError de webpack", () => {
    expect(estChunkIntrouvable(chunkLoadError)).toBe(true);
    expect(estChunkIntrouvable(new Error("Loading chunk 8953 failed."))).toBe(true);
  });

  it("ignore les autres erreurs", () => {
    expect(estChunkIntrouvable(new Error("Server returned 500"))).toBe(false);
    expect(estChunkIntrouvable("ChunkLoadError")).toBe(false);
  });
});

describe("rechargerSiChunkIntrouvable", () => {
  it("recharge une fois puis s'abstient pendant une minute", () => {
    const stockage = stockageEnMemoire();
    const recharger = vi.fn();

    expect(rechargerSiChunkIntrouvable(chunkLoadError, { stockage, maintenant: 1, recharger })).toBe(true);
    expect(rechargerSiChunkIntrouvable(chunkLoadError, { stockage, maintenant: 30_000, recharger })).toBe(false);
    expect(rechargerSiChunkIntrouvable(chunkLoadError, { stockage, maintenant: 90_000, recharger })).toBe(true);
    expect(recharger).toHaveBeenCalledTimes(2);
  });

  it("ne recharge pas pour une autre erreur ni sans stockage", () => {
    const recharger = vi.fn();

    expect(rechargerSiChunkIntrouvable(new Error("boom"), { stockage: stockageEnMemoire(), recharger })).toBe(false);
    expect(rechargerSiChunkIntrouvable(chunkLoadError, { stockage: null, recharger })).toBe(false);
    expect(recharger).not.toHaveBeenCalled();
  });
});
