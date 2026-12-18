import { describe, expect, it } from "vitest";

import { modeleDepuisListe, scopeDepuisQuery, urlDeSortieTunnel } from "./depart";

describe("modeleDepuisListe", () => {
  it("présélectionne le modèle de la liste d'origine", () => {
    expect(modeleDepuisListe("a_acquerir")).toBe("inviter_nouveaux_cfa");
    expect(modeleDepuisListe("a_mobiliser")).toBe("mobiliser_premiere_collaboration");
    expect(modeleDepuisListe("a_relancer")).toBe("relancer_cfa_peu_actifs");
  });

  it("ne présélectionne rien pour « à compléter » ni hors liste", () => {
    expect(modeleDepuisListe("a_completer")).toBeNull();
    expect(modeleDepuisListe(undefined)).toBeNull();
  });
});

describe("urlDeSortieTunnel", () => {
  it("revient sur la liste d'origine, territoire conservé", () => {
    expect(urlDeSortieTunnel({ liste: "a_acquerir", query: "?territoire=75&departement=33" })).toBe(
      "/suivi-des-indicateurs/cfa/listes/a-acquerir?territoire=75&departement=33"
    );
  });

  it("revient sur le suivi des CFA quand le départ n'est pas une liste", () => {
    expect(urlDeSortieTunnel({ query: "?territoire=84" })).toBe("/suivi-des-indicateurs/cfa?territoire=84");
    expect(urlDeSortieTunnel({ query: "" })).toBe("/suivi-des-indicateurs/cfa");
  });
});

describe("scopeDepuisQuery", () => {
  it("prend la France sans territoire ou avec « france »", () => {
    expect(scopeDepuisQuery("")).toEqual({ national: true });
    expect(scopeDepuisQuery("?territoire=france")).toEqual({ national: true });
  });

  it("prend la région, et le département quand il est donné", () => {
    expect(scopeDepuisQuery("?territoire=75")).toEqual({ region: "75" });
    expect(scopeDepuisQuery("?territoire=75&departement=33")).toEqual({ region: "75", departement: "33" });
  });
});
