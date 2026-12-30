import { ObjectId } from "mongodb";
import { zodToMongoSchema } from "shared";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { anonymiserDocument, compilerArbre, ErreurDeRegle, nouvellesStatistiques, prefixer } from "./arbre";
import { creerOutils, PERSONNE_ABSENTE, type Contexte } from "./contexte";

const SECRET = "secret-de-test-assez-long-pour-la-cle-hmac";

const schema = zodToMongoSchema(
  z.object({
    _id: z.any(),
    nom: z.string(),
    meta: z.object({ source: z.string(), detail: z.string().nullish() }).nullish(),
    liste: z.array(z.object({ code: z.string(), texte: z.string() })),
    parCode: z.record(z.string(), z.object({ commentaire: z.string().nullable(), situation: z.string() })),
    libre: z.unknown(),
    variante: z.union([z.object({ a: z.string() }), z.object({ b: z.number() })]).nullish(),
  })
);

const contexte = (document: Record<string, unknown>): Contexte => ({
  ...creerOutils(SECRET),
  document,
  personne: PERSONNE_ABSENTE,
});

describe("compilerArbre", () => {
  it("liste les feuilles non classées, y compris les valeurs des dictionnaires et les branches d'union", () => {
    const arbre = compilerArbre(schema, { _id: "garder", nom: "garder" });

    expect(arbre.nonClassees).toEqual([
      "meta.source",
      "meta.detail",
      "liste[].code",
      "liste[].texte",
      "parCode.*.commentaire",
      "parCode.*.situation",
      "libre",
      "variante.a",
      "variante.b",
    ]);
  });

  it("applique garder à tout un sous-arbre et laisse une règle plus précise l'emporter", () => {
    const arbre = compilerArbre(schema, {
      _id: "garder",
      nom: "garder",
      meta: "garder",
      "meta.detail": "vider",
      liste: "garder",
      parCode: "garder",
      "parCode.*.commentaire": () => "fixe",
      libre: "vider",
      variante: "garder",
    });

    expect(arbre.nonClassees).toEqual([]);
  });
});

describe("anonymiserDocument", () => {
  const arbre = compilerArbre(schema, {
    _id: "garder",
    nom: (valeur: string) => valeur.toUpperCase(),
    meta: "garder",
    "meta.detail": "vider",
    liste: "garder",
    "liste[].texte": () => "fixe",
    parCode: "garder",
    "parCode.*.commentaire": (valeur) => (valeur === null ? null : "fixe"),
    libre: "garder",
    variante: "garder",
  });

  it("retire les clés hors schéma à chaque niveau et les compte par chemin", () => {
    const statistiques = nouvellesStatistiques();
    const document = {
      _id: new ObjectId(),
      nom: "dupont",
      inconnue: "secret",
      meta: { source: "erp", detail: "x", autre: "secret" },
      liste: [{ code: "A", texte: "t", cachee: "secret" }],
      parCode: { "14": { commentaire: "c", situation: "S", cachee: "secret" }, "clé avec espace": { situation: "S" } },
      libre: "valeur",
      variante: { a: "x", b: 2, c: "secret" },
    };

    const sortie = anonymiserDocument(arbre, document, contexte(document), statistiques);

    expect(sortie).toEqual({
      _id: document._id,
      nom: "DUPONT",
      meta: { source: "erp" },
      liste: [{ code: "A", texte: "fixe" }],
      parCode: { "14": { commentaire: "fixe", situation: "S" } },
      libre: "valeur",
      variante: { a: "x", b: 2 },
    });
    expect(JSON.stringify(sortie)).not.toContain("secret");
    expect(Object.fromEntries(statistiques.clesRetirees)).toEqual({
      inconnue: 1,
      "meta.autre": 1,
      "liste[].cachee": 1,
      "parCode.*.cachee": 1,
      "parCode.<clé>": 1,
      "variante.c": 1,
    });
  });

  it("retire une valeur d'un type inattendu au lieu de la copier", () => {
    const statistiques = nouvellesStatistiques();
    const document = { _id: 1, nom: "a", meta: "texte", liste: { code: "A" }, libre: { nom: "secret" }, parCode: [] };

    const sortie = anonymiserDocument(arbre, document, contexte(document), statistiques);

    expect(sortie).toEqual({ _id: 1, nom: "A" });
    expect(Object.fromEntries(statistiques.typesInattendus)).toEqual({ meta: 1, liste: 1, libre: 1, parCode: 1 });
  });

  it("garde null et undefined tels quels hors des règles", () => {
    const document = { _id: 1, nom: "A", meta: null, liste: [], parCode: {}, variante: null };

    expect(anonymiserDocument(arbre, document, contexte(document), nouvellesStatistiques())).toEqual(document);
  });

  it("retire les clés hors schéma de l'objet rendu par une règle", () => {
    const arbreAvecRegleObjet = compilerArbre(schema, { "": "garder", meta: (valeur) => valeur });
    const statistiques = nouvellesStatistiques();
    const document = { _id: 1, meta: { source: "erp", autre: "secret" } };

    const sortie = anonymiserDocument(arbreAvecRegleObjet, document, contexte(document), statistiques);

    expect(sortie).toEqual({ _id: 1, meta: { source: "erp" } });
    expect(Object.fromEntries(statistiques.clesRetirees)).toEqual({ "meta.autre": 1 });
  });
});

describe("erreurs des règles", () => {
  it("ne cite jamais la valeur traitée", () => {
    const arbre = compilerArbre(schema, {
      "": "garder",
      nom: (valeur: string) => {
        throw new Error(`valeur refusée : ${valeur}`);
      },
    });
    const document = { _id: 1, nom: "Dupont" };

    const essai = () => anonymiserDocument(arbre, document, contexte(document), nouvellesStatistiques());

    expect(essai).toThrow(ErreurDeRegle);
    expect(essai).toThrow("Règle d'anonymisation en échec sur nom");
    try {
      essai();
    } catch (erreur) {
      expect(JSON.stringify(erreur, Object.getOwnPropertyNames(erreur))).not.toContain("Dupont");
    }
  });
});

describe("prefixer", () => {
  it("préfixe chaque chemin", () => {
    expect(prefixer({ a: "garder", "b[].c": "vider" }, "snapshot")).toEqual({
      "snapshot.a": "garder",
      "snapshot.b[].c": "vider",
    });
  });
});
