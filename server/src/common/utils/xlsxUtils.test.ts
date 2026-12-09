import ExcelJs from "exceljs";
import { describe, expect, it } from "vitest";

import { nomOngletExcel, nomsOngletsExcel } from "./xlsxUtils";

describe("nomOngletExcel", () => {
  it("remplace les caractères refusés par Excel", () => {
    expect(nomOngletExcel("Collab. à traiter/recontacter")).toBe("Collab. à traiter-recontacter");
    expect(nomOngletExcel("a*b?c:d\\e/f[g]h")).toBe("a-b-c-d-e-f-g-h");
  });

  it("retire les apostrophes en bord de nom", () => {
    expect(nomOngletExcel("'Traités'")).toBe("Traités");
  });

  it("tronque à 31 caractères", () => {
    expect(nomOngletExcel("A traiter - Activités juridiques et comptables")).toBe("A traiter - Activités juridique");
  });

  it("ne renvoie jamais un nom vide", () => {
    expect(nomOngletExcel("''")).toBe("Feuille");
  });
});

describe("nomsOngletsExcel", () => {
  it("suffixe les noms qui se confondent une fois tronqués, sans tenir compte de la casse", () => {
    const noms = nomsOngletsExcel([
      "A traiter - Responsable de secteur commerce",
      "A traiter - responsable de secteur industrie",
      "À traiter",
    ]);

    expect([...noms.values()]).toEqual([
      "A traiter - Responsable de sect",
      "A traiter - responsable de (2)",
      "À traiter",
    ]);
  });

  it("produit des noms qu'exceljs accepte tous", () => {
    const libelles = [
      "Collab. à traiter/recontacter",
      "Collab. traités",
      "'[Prioritaires]'",
      "A traiter - Responsable de secteur commerce",
      "A traiter - responsable de secteur industrie",
    ];
    const classeur = new ExcelJs.Workbook();

    for (const nom of nomsOngletsExcel(libelles).values()) {
      expect(() => classeur.addWorksheet(nom)).not.toThrow();
    }
    expect(classeur.worksheets).toHaveLength(libelles.length);
  });
});
