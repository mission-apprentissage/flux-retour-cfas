import { describe, expect, it } from "vitest";

import { normalisePersonIdentifiant } from "@/common/utils/identifiantUtils";
import { dedupNom } from "@/common/utils/mongoUtils";

import { Cle } from "./cle";
import { PseudonymeurNoms, cleNom, motFictifLibre } from "./mots";

const SECRET = "secret-de-test-assez-long-pour-la-cle-hmac";
const DATE = new Date("2008-04-12T00:00:00.000Z");

const nouveau = (secret = SECRET) => new PseudonymeurNoms(new Cle(secret));

const NOMS = [
  "Dupont",
  "DUPONT",
  "dupont",
  "Hélène",
  "HÉLÈNE",
  "HELENE",
  "He\u0301le\u0300ne",
  "Jean-Pierre",
  "JEAN PIERRE",
  "jean pierre",
  "Weiß",
  "D'Arc",
  "N’Diaye",
  "Œuvre",
  "OEUVRE",
  "Ðorđević",
  "Иван",
  "ИВАН",
  "Mac Donald",
  "McDONALD",
  "Lê Thị",
  "Ali  Ben",
  "O.Neil",
];

const enLettres = (nombre: number) => {
  let resultat = "";
  let reste = nombre;
  do {
    resultat = String.fromCharCode(97 + (reste % 26)) + resultat;
    reste = Math.floor(reste / 26);
  } while (reste > 0);
  return resultat;
};

const normaliser = (nom: string, prenom: string) =>
  normalisePersonIdentifiant({ nom, prenom, date_de_naissance: DATE });

describe("PseudonymeurNoms", () => {
  it("donne le même pseudonyme pour une même clé et un autre pour une autre clé", () => {
    const a = nouveau();
    const b = nouveau();
    const c = nouveau("une-autre-cle-tout-aussi-longue-que-la-premiere");
    for (const nom of NOMS) {
      expect(a.pseudonymiser(nom)).toBe(b.pseudonymiser(nom));
    }
    expect(NOMS.filter((nom) => a.pseudonymiser(nom) === c.pseudonymiser(nom))).toEqual([]);
  });

  it("garde les séparateurs et la casse de chaque mot", () => {
    const noms = nouveau();
    expect(noms.pseudonymiser("Jean-Pierre")).toMatch(/^\p{Lu}\p{Ll}+-\p{Lu}\p{Ll}+$/u);
    expect(noms.pseudonymiser("JEAN PIERRE")).toMatch(/^\p{Lu}+ \p{Lu}+$/u);
    expect(noms.pseudonymiser("d'arc")).toMatch(/^\p{Ll}+'\p{Ll}+$/u);
    expect(noms.pseudonymiser("Ali  Ben")).toMatch(/^\p{Lu}\p{Ll}+ {2}\p{Lu}\p{Ll}+$/u);
  });

  it("ne garde aucun mot ni nombre réel", () => {
    const noms = nouveau();
    expect(noms.pseudonymiser("Dupont 2024")).not.toMatch(/dupont|2024/i);
    for (const nom of NOMS) {
      for (const mot of dedupNom(nom)
        .split(/[^\p{L}]+/u)
        .filter((m) => m.length > 3)) {
        expect(dedupNom(noms.pseudonymiser(nom))).not.toContain(mot);
      }
    }
  });

  it("commute avec normalisePersonIdentifiant", () => {
    const noms = nouveau();
    for (const nom of NOMS) {
      for (const prenom of NOMS) {
        const reel = normaliser(nom, prenom);
        const depuisLeReel = normaliser(noms.pseudonymiser(nom), noms.pseudonymiser(prenom));
        const depuisLeNormalise = normaliser(noms.pseudonymiser(reel.nom), noms.pseudonymiser(reel.prenom));
        expect(depuisLeNormalise).toEqual(depuisLeReel);
      }
    }
  });

  it("reste injectif au niveau de normalisePersonIdentifiant", () => {
    const noms = nouveau();
    const reels = new Map<string, string>();
    for (const nom of NOMS) {
      for (const prenom of NOMS) {
        const reel = normaliser(nom, prenom);
        const fictif = normaliser(noms.pseudonymiser(nom), noms.pseudonymiser(prenom));
        const cleFictive = `${fictif.nom}|${fictif.prenom}`;
        const cleReelle = `${reel.nom}|${reel.prenom}`;
        expect(reels.get(cleFictive) ?? cleReelle).toBe(cleReelle);
        reels.set(cleFictive, cleReelle);
      }
    }
  });

  it("garde l'équivalence de dedupNomExpr sans en créer d'autre", () => {
    const noms = nouveau();
    for (const a of NOMS) {
      for (const b of NOMS) {
        const equivalentsFictifs = dedupNom(noms.pseudonymiser(a)) === dedupNom(noms.pseudonymiser(b));
        if (dedupNom(a) === dedupNom(b)) {
          expect(equivalentsFictifs, `${a} / ${b}`).toBe(true);
        }
        if (cleNom(a) !== cleNom(b)) {
          expect(equivalentsFictifs, `${a} / ${b}`).toBe(false);
        }
      }
    }
  });

  it("donne des variantes accentuées distinctes, égales sans accents", () => {
    const noms = nouveau();
    const sansAccent = noms.pseudonymiser("HELENE");
    const avecAccents = noms.pseudonymiser("HÉLÈNE");
    const autreAccent = noms.pseudonymiser("HÉLENE");
    expect(new Set([sansAccent, avecAccents, autreAccent]).size).toBe(3);
    expect(dedupNom(avecAccents)).toBe(dedupNom(sansAccent));
    expect(dedupNom(autreAccent)).toBe(dedupNom(sansAccent));
  });

  it("laisse null, undefined et la chaîne vide", () => {
    const noms = nouveau();
    expect(noms.pseudonymiserOptionnel(null)).toBeNull();
    expect(noms.pseudonymiserOptionnel(undefined)).toBeUndefined();
    expect(noms.pseudonymiserOptionnel("")).toBe("");
  });

  it("tient deux cent mille mots distincts sans collision", () => {
    const noms = nouveau();
    const fictifs = new Set<string>();
    for (let index = 0; index < 200_000; index++) {
      fictifs.add(noms.pseudonymiser(`mot${enLettres(index)}`));
    }
    expect(fictifs.size).toBe(200_000);
  }, 120_000);
});

describe("motFictifLibre", () => {
  it("donne un mot de lettres minuscules", () => {
    const cle = new Cle(SECRET);
    expect(motFictifLibre(cle, "voie", "x")).toMatch(/^[a-z]{3,}$/);
  });
});
