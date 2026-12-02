import {
  WEBINAIRE_MODELES,
  WEBINAIRE_MODELES_DEFINITIONS,
  WEBINAIRE_SIGNATURE_PAR_DEFAUT,
} from "shared/constants/webinaires";
import { describe, expect, it } from "vitest";

import {
  adressePreinscription,
  libelleCreneau,
  messagePrerempli,
  objetPrerempli,
  validerInvitation,
} from "./invitation";

describe("textes préremplis", () => {
  it("propose un objet par modèle, et celui de « sans modèle » quand aucun n'est choisi", () => {
    for (const modele of WEBINAIRE_MODELES) {
      expect(objetPrerempli(modele)).toBe(WEBINAIRE_MODELES_DEFINITIONS[modele].objetInvitation);
    }
    expect(objetPrerempli(null)).toBe(WEBINAIRE_MODELES_DEFINITIONS.sans_modele.objetInvitation);
  });

  it("signe le message du nom de l'organisation, ou de l'équipe du Tableau de bord à défaut", () => {
    expect(messagePrerempli("relancer_cfa_peu_actifs", "DDETS Gironde")).toMatch(/\n\nCordialement,\nDDETS Gironde$/);
    expect(messagePrerempli("relancer_cfa_peu_actifs", null)).toMatch(
      new RegExp(`\\n\\nCordialement,\\n${WEBINAIRE_SIGNATURE_PAR_DEFAUT}$`)
    );
  });
});

describe("validerInvitation", () => {
  it("accepte un objet et un message renseignés", () => {
    expect(validerInvitation("Invitation", "Bonjour,")).toEqual({});
  });

  it("refuse un objet ou un message vide ou blanc", () => {
    expect(validerInvitation("  ", "")).toEqual({
      objet: "Indiquez l'objet de l'invitation",
      message: "Rédigez le message de l'invitation",
    });
  });

  it("refuse un objet ou un message trop long", () => {
    const erreurs = validerInvitation("a".repeat(201), "b".repeat(5001));
    expect(erreurs.objet).toMatch(/200 caractères/);
    expect(erreurs.message).toMatch(/5000 caractères/);
  });
});

describe("libelleCreneau", () => {
  it("écrit le jour en toutes lettres et les heures comme dans le courriel", () => {
    expect(libelleCreneau({ date: "2026-12-15", heureDebut: "10:00", heureFin: "11:30" })).toBe(
      "mardi 15 décembre 2026, de 10 h 00 à 11 h 30"
    );
  });

  it("reste vide tant que la date ou une heure manque", () => {
    expect(libelleCreneau({ date: "", heureDebut: "10:00", heureFin: "11:00" })).toBe("");
    expect(libelleCreneau({ date: "2026-12-15", heureDebut: "10:00", heureFin: "" })).toBe("");
  });
});

describe("adressePreinscription", () => {
  it("pointe la page publique des webinaires du même domaine", () => {
    expect(adressePreinscription("https://cfas.apprentissage.beta.gouv.fr")).toBe(
      "https://cfas.apprentissage.beta.gouv.fr/webinaires"
    );
  });
});
