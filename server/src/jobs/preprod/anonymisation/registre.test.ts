import { describe, expect, it } from "vitest";

import { modelDescriptors } from "@/common/model/collections";
import { getDbCollection } from "@/common/mongodb";
import { useMongo } from "@tests/jest/setupMongo";
import {
  CLE_INCONNUE,
  GenerateurDeSentinelles,
  SECRET_DE_TEST,
  verifierSortie,
} from "@tests/utils/sentinellesAnonymisation";

import { anonymiserDocument, nouvellesStatistiques } from "./arbre";
import { creerOutils } from "./contexte";
import { arbreDe, COLLECTIONS_HORS_DESCRIPTEURS, REGISTRE, type Anonymisation } from "./registre";
import { observerEffectif, USAGES_TIRES } from "./regles/effectif";

const anonymisees = Object.entries(REGISTRE).filter(
  (entree): entree is [string, Anonymisation] => entree[1].mode === "anonymiser"
);

describe("registre", () => {
  it("classe chaque collection connue et rien d'autre", () => {
    const connues = [...modelDescriptors.map(({ collectionName }) => collectionName), ...COLLECTIONS_HORS_DESCRIPTEURS];

    expect(Object.keys(REGISTRE).sort()).toEqual([...new Set(connues)].sort());
  });

  it.each(anonymisees.map(([collection]) => collection))("classe chaque feuille de %s", (collection) => {
    const arbre = arbreDe(collection);

    expect(arbre.nonClassees).toEqual([]);
    expect(arbre.libresSansRegle).toEqual([]);
  });

  it("n'observe pour les tirages que les valeurs acceptées par le schéma des effectifs", () => {
    const outils = creerOutils(SECRET_DE_TEST);

    observerEffectif({ apprenant: { nationalite: 7, representant_legal: { pcs: 11 } } }, outils);
    observerEffectif({ apprenant: { nationalite: 1, representant_legal: { pcs: 10 } } }, outils);

    expect(outils.distributions.nombre(USAGES_TIRES.nationalite, 7)).toBe(0);
    expect(outils.distributions.nombre(USAGES_TIRES.nationalite, 1)).toBe(1);
    expect(outils.distributions.nombre(USAGES_TIRES.pcs, 11)).toBe(0);
    expect(outils.distributions.nombre(USAGES_TIRES.pcs, 10)).toBe(1);
  });
});

describe("documents sentinelles", () => {
  useMongo();

  const generateur = new GenerateurDeSentinelles();
  const documents = new Map(anonymisees.map(([collection]) => [collection, generateur.documentsDe(collection)]));

  const preparer = () => {
    const outils = creerOutils(SECRET_DE_TEST);
    for (const [collection, entree] of anonymisees) {
      for (const document of documents.get(collection) ?? []) {
        entree.observer?.(document, outils);
      }
    }
    return outils;
  };

  it.each(anonymisees.map(([collection]) => collection))(
    "%s : aucune donnée personnelle ni clé inconnue ne sort, la sortie passe le validateur",
    async (collection) => {
      const outils = preparer();
      const entree = REGISTRE[collection] as Anonymisation;
      const arbre = arbreDe(collection);

      for (const document of documents.get(collection) ?? []) {
        const statistiques = nouvellesStatistiques();
        const sortie = anonymiserDocument(
          arbre,
          document,
          { ...outils, document, personne: entree.personne(document, outils) },
          statistiques
        );
        const { fuites, gardeesPerdues } = verifierSortie(collection, generateur.sentinellesDe(document), sortie);

        expect(sortie._id).toEqual(document._id);
        expect(JSON.stringify(sortie)).not.toContain(CLE_INCONNUE);
        expect(statistiques.clesRetirees.size).toBeGreaterThan(0);
        expect(fuites).toEqual([]);
        expect(gardeesPerdues).toEqual([]);
        await expect(getDbCollection(collection).insertOne(sortie as never)).resolves.toBeTruthy();
        await getDbCollection(collection).deleteMany({});
      }
    }
  );
});
