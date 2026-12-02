import type { ICfaDejaInvite } from "shared/models/data/nationalStats.model";
import { describe, expect, it } from "vitest";

import { classerDejaInvites, libelleTerritoire } from "./selection";

const cfa = (id: string) =>
  ({ id, nom: id, uai: null, siret: "1", adresse: null, webinaires_a_venir: [] }) as ICfaDejaInvite;

describe("classerDejaInvites", () => {
  const dejaInvites = [cfa("a"), cfa("b"), cfa("c")];

  it("ne retient que les CFA cochés, en attente tant que l'organisateur n'a pas confirmé", () => {
    const { enAttente, confirmes } = classerDejaInvites(dejaInvites, {
      ids: new Set(["a", "b", "autre"]),
      confirmes: new Set(["b"]),
    });

    expect(enAttente.map(({ id }) => id)).toEqual(["a"]);
    expect(confirmes.map(({ id }) => id)).toEqual(["b"]);
  });

  it("ignore une confirmation dont le CFA a été décoché", () => {
    const { enAttente, confirmes } = classerDejaInvites(dejaInvites, {
      ids: new Set(["a"]),
      confirmes: new Set(["c"]),
    });

    expect(enAttente.map(({ id }) => id)).toEqual(["a"]);
    expect(confirmes).toEqual([]);
  });
});

describe("libelleTerritoire", () => {
  it("donne à la DDETS son département et à la DREETS sa région, quel que soit le territoire consulté", () => {
    expect(libelleTerritoire({ type: "DDETS", regions: ["75"], codeDepartement: "33" }, {})).toBe(
      "Département Gironde (33)"
    );
    expect(libelleTerritoire({ type: "DREETS", regions: ["75"] }, { national: true })).toBe(
      "Région Nouvelle-Aquitaine"
    );
  });

  it("suit pour l'administrateur le territoire d'où il est parti", () => {
    const admin = { type: "ADMINISTRATEUR", regions: [] };

    expect(libelleTerritoire(admin, { national: true })).toBe("France entière");
    expect(libelleTerritoire(admin, { region: "75" })).toBe("Région Nouvelle-Aquitaine");
    expect(libelleTerritoire(admin, { region: "75", departement: "33" })).toBe("Département Gironde (33)");
  });
});
