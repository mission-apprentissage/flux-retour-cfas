import { describe, expect, it } from "vitest";

import { dureeMinutes, INFOS_VIDES, libelleDuree, maintenantParis, titrePrerempli, validerInfos } from "./infos";

// 1er décembre 2026, 10 h 30 à Paris (CET, UTC+1).
const MAINTENANT = new Date("2026-12-01T09:30:00.000Z");

const infosValides = {
  date: "2026-12-11",
  heureDebut: "14:00",
  heureFin: "15:30",
  lienVisio: "https://visio.numerique.gouv.fr/tba-zcjl-amm",
};

describe("maintenantParis", () => {
  it("donne le jour et l'heure de Paris, en hiver comme en été", () => {
    expect(maintenantParis(new Date("2026-12-01T09:30:00.000Z"))).toEqual({ date: "2026-12-01", heure: "10:30" });
    expect(maintenantParis(new Date("2026-07-01T09:30:00.000Z"))).toEqual({ date: "2026-07-01", heure: "11:30" });
  });

  it("passe au jour suivant à Paris quand il est minuit passé en UTC+1", () => {
    expect(maintenantParis(new Date("2026-12-01T23:30:00.000Z"))).toEqual({ date: "2026-12-02", heure: "00:30" });
  });
});

describe("durée", () => {
  it("se calcule entre l'heure de début et l'heure de fin", () => {
    expect(dureeMinutes("14:00", "15:30")).toBe(90);
    expect(dureeMinutes("14:00", "")).toBeNull();
    expect(dureeMinutes("", "15:30")).toBeNull();
  });

  it("s'écrit en heures et minutes", () => {
    expect(libelleDuree(45)).toBe("45 min");
    expect(libelleDuree(60)).toBe("1 h");
    expect(libelleDuree(90)).toBe("1 h 30");
    expect(libelleDuree(125)).toBe("2 h 05");
  });

  it("reste vide quand elle est inconnue, nulle ou négative", () => {
    expect(libelleDuree(null)).toBe("");
    expect(libelleDuree(0)).toBe("");
    expect(libelleDuree(-30)).toBe("");
  });
});

describe("titrePrerempli", () => {
  it("reprend le titre du modèle et ajoute l'organisation de l'organisateur", () => {
    expect(titrePrerempli("inviter_nouveaux_cfa", "DREETS Nouvelle-Aquitaine")).toBe(
      "Découvrez la plateforme de collaboration nationale avec les Missions Locales | Tableau de bord de l'apprentissage [Webinaire DREETS Nouvelle-Aquitaine]"
    );
  });

  it("n'ajoute rien sans organisation et prend « sans modèle » quand aucun modèle n'est choisi", () => {
    expect(titrePrerempli("sans_modele")).toBe("Webinaire | Tableau de bord de l'apprentissage");
    expect(titrePrerempli(null)).toBe("Webinaire | Tableau de bord de l'apprentissage");
  });
});

describe("validerInfos", () => {
  it("accepte des informations complètes à venir", () => {
    expect(validerInfos(infosValides, "Mon webinaire", MAINTENANT)).toEqual({});
  });

  it("demande tous les champs quand rien n'est saisi", () => {
    expect(Object.keys(validerInfos(INFOS_VIDES, "", MAINTENANT)).sort()).toEqual([
      "date",
      "heureDebut",
      "heureFin",
      "lienVisio",
      "titre",
    ]);
  });

  it("refuse une date passée mais accepte aujourd'hui, à Paris", () => {
    expect(validerInfos({ ...infosValides, date: "2026-11-30" }, "T", MAINTENANT).date).toBe(
      "La date du webinaire doit être à venir"
    );
    expect(
      validerInfos({ ...infosValides, date: "2026-12-01", heureDebut: "16:00", heureFin: "17:00" }, "T", MAINTENANT)
    ).toEqual({});
  });

  it("refuse, aujourd'hui, une heure de début déjà passée ou en cours", () => {
    const aujourdhui = { ...infosValides, date: "2026-12-01", heureFin: "18:00" };
    expect(validerInfos({ ...aujourdhui, heureDebut: "10:30" }, "T", MAINTENANT).heureDebut).toBe(
      "L'heure de début doit être à venir"
    );
    expect(validerInfos({ ...aujourdhui, heureDebut: "09:00" }, "T", MAINTENANT).heureDebut).toBe(
      "L'heure de début doit être à venir"
    );
  });

  it("ne reproche pas l'heure de début quand la date est déjà refusée", () => {
    expect(validerInfos({ ...infosValides, date: "2026-11-30", heureDebut: "08:00" }, "T", MAINTENANT)).toEqual({
      date: "La date du webinaire doit être à venir",
    });
  });

  it("exige une fin après le début", () => {
    expect(validerInfos({ ...infosValides, heureFin: "14:00" }, "T", MAINTENANT).heureFin).toBe(
      "L'heure de fin doit être après l'heure de début"
    );
    expect(validerInfos({ ...infosValides, heureFin: "13:00" }, "T", MAINTENANT).heureFin).toBe(
      "L'heure de fin doit être après l'heure de début"
    );
  });

  it("exige un titre non vide d'au plus 250 caractères", () => {
    expect(validerInfos(infosValides, "   ", MAINTENANT).titre).toBe("Donnez un titre à votre webinaire");
    expect(validerInfos(infosValides, "a".repeat(251), MAINTENANT).titre).toMatch(/250 caractères/);
    expect(validerInfos(infosValides, "a".repeat(250), MAINTENANT).titre).toBeUndefined();
  });

  it("exige un lien https valide", () => {
    expect(validerInfos({ ...infosValides, lienVisio: "visio.exemple.fr/salle" }, "T", MAINTENANT).lienVisio).toMatch(
      /https:\/\//
    );
    expect(
      validerInfos({ ...infosValides, lienVisio: "http://visio.exemple.fr/salle" }, "T", MAINTENANT).lienVisio
    ).toMatch(/https:\/\//);
    expect(validerInfos({ ...infosValides, lienVisio: "  https://visio.exemple.fr/salle  " }, "T", MAINTENANT)).toEqual(
      {}
    );
  });
});
