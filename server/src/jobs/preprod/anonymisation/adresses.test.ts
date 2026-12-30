import { zAdresseWithMissionLocale } from "shared/models/parts/adresseSchema";
import { describe, expect, it } from "vitest";

import {
  TableCommunes,
  adresseFictive,
  adresseReduite,
  codePostalDeNaissanceReduit,
  departementDuCodePostal,
} from "./adresses";
import { Cle } from "./cle";

const cle = new Cle("secret-de-test-assez-long-pour-la-cle-hmac");

const communes = () => {
  const table = new TableCommunes();
  for (const [code_postal, code_insee, commune] of [
    ["92110", "92024", "CLICHY"],
    ["92300", "92044", "LEVALLOIS-PERRET"],
    ["92200", "92051", "NEUILLY-SUR-SEINE"],
  ]) {
    table.observer({ code_postal, code_insee, commune, departement: "92", region: "11", mission_locale_id: 7 });
  }
  table.observer({
    code_postal: "92100",
    code_insee: "92012",
    commune: "BOULOGNE",
    departement: "92",
    mission_locale_id: 8,
  });
  return table;
};

const REELLE = {
  numero: 12,
  repetition_voie: "B" as const,
  voie: "rue Victor Hugo",
  complement: "Bâtiment C, 3e étage",
  code_postal: "92110",
  code_insee: "92024",
  commune: "CLICHY",
  departement: "92",
  region: "11",
  academie: "25",
  complete: "12 B rue Victor Hugo 92110 CLICHY",
  pays: "FR" as const,
  mission_locale_id: 7,
};

describe("TableCommunes", () => {
  it("tire une commune de la même mission locale, la même pour une même identité", () => {
    const table = communes();
    const tiree = table.tirer(cle, "dupont|lea|2008-04-12", { missionLocaleId: 7 });
    expect(["92024", "92044", "92051"]).toContain(tiree?.code_insee);
    expect(table.tirer(cle, "dupont|lea|2008-04-12", { missionLocaleId: 7 })).toEqual(tiree);
    const tirees = new Set(
      Array.from({ length: 50 }, (_, index) => table.tirer(cle, `id${index}`, { missionLocaleId: 7 })?.code_insee)
    );
    expect(tirees.size).toBe(3);
  });

  it("retrouve la mission locale par le code INSEE, sinon tire dans le département", () => {
    const table = communes();
    expect(table.missionLocaleDeLInsee("92012")).toBe(8);
    expect(table.tirer(cle, "id", { codeInsee: "92012" })?.code_insee).toBe("92012");
    expect(table.tirer(cle, "id", { codePostal: "92999" })?.departement).toBe("92");
    expect(table.tirer(cle, "id", { codePostal: "13001" })).toBeNull();
  });
});

describe("adresseFictive", () => {
  it("ne garde que la mission locale, le département, la région et le pays", () => {
    const fictive = adresseFictive(cle, communes(), "dupont|lea|2008-04-12", REELLE);
    expect(zAdresseWithMissionLocale.strict().parse(fictive)).toEqual(fictive);
    expect(fictive).toMatchObject({ mission_locale_id: 7, departement: "92", region: "11", pays: "FR" });
    expect(fictive?.voie).not.toMatch(/hugo/i);
    expect(fictive?.repetition_voie).toBeUndefined();
    expect(fictive?.complement).toBeUndefined();
    expect(fictive?.complete).toBe(`${fictive?.numero} ${fictive?.voie} ${fictive?.code_postal} ${fictive?.commune}`);
  });

  it("vide la commune quand aucune ne peut être tirée", () => {
    const fictive = adresseFictive(cle, new TableCommunes(), "id", {
      ...REELLE,
      mission_locale_id: null,
      departement: undefined,
    });
    expect(fictive).toMatchObject({ code_postal: null, code_insee: null });
    expect(fictive?.commune).toBeUndefined();
    expect(zAdresseWithMissionLocale.strict().safeParse(fictive).success).toBe(true);
  });

  it("garde null et undefined", () => {
    expect(adresseFictive(cle, communes(), "id", null)).toBeNull();
    expect(adresseFictive(cle, communes(), "id", undefined)).toBeUndefined();
  });
});

describe("adresse de naissance", () => {
  it("réduit au département et au pays", () => {
    expect(
      adresseReduite({ code_postal: "75012", commune: "PARIS 12", code_insee: "75112", pays: "FR" as const })
    ).toEqual({
      departement: "75",
      pays: "FR",
    });
    expect(codePostalDeNaissanceReduit("75012")).toBeNull();
    expect(codePostalDeNaissanceReduit("99109")).toBe("99109");
    expect(codePostalDeNaissanceReduit(undefined)).toBeUndefined();
  });

  it("déduit le département du code postal", () => {
    expect(departementDuCodePostal("97411")).toBe("974");
    expect(departementDuCodePostal("20090")).toBe("2A");
    expect(departementDuCodePostal("20200")).toBe("2B");
    expect(departementDuCodePostal("1234")).toBeNull();
  });
});
