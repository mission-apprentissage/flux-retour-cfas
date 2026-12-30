import { describe, expect, it } from "vitest";

import { jourMetier } from "@/common/utils/dateUtils";
import { normalisePersonIdentifiant } from "@/common/utils/identifiantUtils";

import { Cle } from "./cle";
import { FENETRE_DECALAGE_JOURS, Identites, cleIdentite, lireDateTexte } from "./identite";
import { PseudonymeurNoms } from "./mots";

const cle = new Cle("secret-de-test-assez-long-pour-la-cle-hmac");
const nouveau = () => new Identites(cle, new PseudonymeurNoms(cle));
const JOUR_MS = 86_400_000;

describe("Identites", () => {
  it("décale d'un nombre de jours non nul dans la fenêtre, identique pour les variantes d'un nom", () => {
    const identites = nouveau();
    const decalages = new Set<number>();
    for (let index = 0; index < 2000; index++) {
      const decalage = identites.decalageJours(`Nom${index}`, "Prénom");
      expect(Math.abs(decalage)).toBeGreaterThanOrEqual(1);
      expect(Math.abs(decalage)).toBeLessThanOrEqual(FENETRE_DECALAGE_JOURS);
      decalages.add(decalage);
    }
    expect(decalages.size).toBeGreaterThan(300);
    expect(identites.decalageJours("Hélène", "Jean-Pierre")).toBe(identites.decalageJours("HELENE", "jean pierre"));
  });

  it("garde le jour métier et l'écart entre deux dates d'une même personne", () => {
    const identites = nouveau();
    const minuit = new Date("2008-04-12T00:00:00.000Z");
    const veilleAuSoirEnFrance = new Date("2008-04-11T22:30:00.000Z");
    const decalee = identites.decalerDate(minuit, "Dupont", "Léa");
    const autre = identites.decalerDate(veilleAuSoirEnFrance, "DUPONT", "LEA");
    expect(decalee).not.toEqual(minuit);
    expect(Math.abs((decalee.getTime() - minuit.getTime()) % JOUR_MS)).toBe(0);
    expect(jourMetier(autre)).toEqual(jourMetier(decalee));
    expect(identites.decalerDate(null, "Dupont", "Léa")).toBeNull();
    expect(identites.decalerDate(undefined, "Dupont", "Léa")).toBeUndefined();
  });

  it("décale les dates de la file dans leur format d'origine", () => {
    const identites = nouveau();
    const decalage = identites.decalageJours("Dupont", "Léa");
    const attendu = new Date(Date.UTC(2008, 3, 12) + decalage * JOUR_MS).toISOString().slice(0, 10);
    expect(identites.decalerDateTexte("2008-04-12", "Dupont", "Léa")).toBe(attendu);
    expect(identites.decalerDateTexte("2008-04-12T00:00:00.000Z", "Dupont", "Léa")).toBe(`${attendu}T00:00:00.000Z`);
    expect(identites.decalerDateTexte("2008-04-12T00:00:00+02:00", "Dupont", "Léa")).toBe(`${attendu}T00:00:00+02:00`);
    expect(identites.decalerDateTexte("2008-04-12T00:00:00.000Z", "Dupont", "Léa")).toBe(
      identites.decalerDate(new Date("2008-04-12T00:00:00.000Z"), "Dupont", "Léa").toISOString()
    );
    expect(identites.decalerDateTexte("12/04/2008", "Dupont", "Léa")).toBeNull();
    expect(identites.decalerDateTexte(20080412, "Dupont", "Léa")).toBeNull();
    expect(identites.decalerDateTexte(null, "Dupont", "Léa")).toBeNull();
  });

  it("recalcule identifiant_normalise comme normalisePersonIdentifiant des valeurs fictives", () => {
    const identites = nouveau();
    const reel = { nom: "N’Diaye", prenom: "jean-PIERRE", date_de_naissance: new Date("2008-04-11T22:00:00.000Z") };
    const depuisLeStocke = identites.identifiantNormalise(normalisePersonIdentifiant(reel));
    const depuisLEffectif = normalisePersonIdentifiant({
      nom: identites.noms.pseudonymiser(reel.nom),
      prenom: identites.noms.pseudonymiser(reel.prenom),
      date_de_naissance: identites.decalerDate(reel.date_de_naissance, reel.nom, reel.prenom),
    });
    expect(depuisLeStocke).toEqual(depuisLEffectif);
    expect(depuisLeStocke.nom).not.toContain("DIAYE");
  });

  it("donne la même clé d'identité aux variantes d'écriture d'une personne", () => {
    const date = new Date("2008-04-12T00:00:00.000Z");
    expect(cleIdentite("Hélène", "Jean-Pierre", date)).toBe(
      cleIdentite("HELENE", "jean pierre", new Date("2008-04-11T22:00:00.000Z"))
    );
    expect(cleIdentite("Dupont", "Léa", date)).not.toBe(cleIdentite("Dupont", "Léa", null));
  });

  it("lit les dates de la file", () => {
    expect(lireDateTexte("2008-04-12")).toEqual(new Date("2008-04-12T00:00:00.000Z"));
    expect(lireDateTexte("2008-04-12T00:00:00+02:00")).toEqual(new Date("2008-04-11T22:00:00.000Z"));
    expect(lireDateTexte("12/04/2008")).toBeNull();
  });
});
