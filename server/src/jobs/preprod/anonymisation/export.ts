import type { Writable } from "node:stream";

import { ObjectId, type Db, type Document } from "mongodb";

import { anonymiserDocument, ErreurDeRegle, nouvellesStatistiques, type Arbre, type Statistiques } from "./arbre";
import { creerOutils, type Outils } from "./contexte";
import { EcrivainDeFlux, MARQUEUR_FLUX, VERSION_FLUX, type IndexExporte } from "./flux";
import { arbreDe, REGISTRE, type Anonymisation, type Entree } from "./registre";

const TAILLE_LOT_LECTURE = 1000;

export type RapportExport = {
  collections: Record<string, number>;
  horsRegistre: string[];
  clesRetirees: Record<string, number>;
  typesInattendus: Record<string, number>;
};

export class ErreurExport extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ErreurExport";
  }
}

function identifiant(document: Document): string {
  return document._id instanceof ObjectId ? document._id.toHexString() : "sans ObjectId";
}

function filtreDe(entree: Entree): Document {
  return entree.mode === "anonymiser" ? (entree.filtre?.() ?? {}) : {};
}

function lire(db: Db, nom: string, entree: Entree) {
  return db.collection(nom).find(filtreDe(entree), { batchSize: TAILLE_LOT_LECTURE });
}

async function indexDe(db: Db, nom: string): Promise<IndexExporte[]> {
  const index = await db.collection(nom).listIndexes().toArray();
  return index
    .filter(({ name }) => name !== "_id_")
    .map(({ v: _version, ns: _espace, ...definition }) => definition as IndexExporte);
}

async function observer(db: Db, existantes: Set<string>, outils: Outils): Promise<void> {
  for (const [nom, entree] of Object.entries(REGISTRE)) {
    if (entree.mode !== "anonymiser" || !entree.observer || !existantes.has(nom)) {
      continue;
    }
    for await (const document of lire(db, nom, entree)) {
      try {
        entree.observer(document, outils);
      } catch {
        throw new ErreurExport(`Observation impossible : ${nom} ${identifiant(document)}`);
      }
    }
  }
}

function anonymiser(
  nom: string,
  entree: Anonymisation,
  arbre: Arbre,
  document: Document,
  outils: Outils,
  statistiques: Statistiques
): Document {
  try {
    const personne = entree.personne(document, outils);
    return anonymiserDocument(arbre, document, { ...outils, document, personne }, statistiques);
  } catch (erreur) {
    const champ = erreur instanceof ErreurDeRegle ? ` champ ${erreur.chemin}` : "";
    throw new ErreurExport(`Anonymisation impossible : ${nom} ${identifiant(document)}${champ}`);
  }
}

function ajouter(cible: Record<string, number>, nom: string, comptes: Map<string, number>): void {
  for (const [chemin, nombre] of comptes) {
    cible[`${nom}:${chemin}`] = nombre;
  }
}

export async function exporterAnonymise({
  db,
  sortie,
  secret,
}: {
  db: Db;
  sortie: Writable;
  secret: string;
}): Promise<RapportExport> {
  const outils = creerOutils(secret);
  const noms = Object.keys(REGISTRE);
  const existantes = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map(({ name }) => name));
  const rapport: RapportExport = {
    collections: {},
    horsRegistre: [...existantes].filter((nom) => !(nom in REGISTRE) && !nom.startsWith("system.")).sort(),
    clesRetirees: {},
    typesInattendus: {},
  };

  await observer(db, existantes, outils);

  const ecrivain = new EcrivainDeFlux(sortie);
  await ecrivain.ecrire({ t: "flux", marqueur: MARQUEUR_FLUX, version: VERSION_FLUX, cree_le: new Date() });
  for (const nom of noms) {
    const entree = REGISTRE[nom];
    const existe = existantes.has(nom);
    await ecrivain.ecrire({ t: "collection", nom, index: existe ? await indexDe(db, nom) : [] });
    const statistiques = nouvellesStatistiques();
    const arbre = entree.mode === "anonymiser" ? arbreDe(nom) : null;
    let documents = 0;
    if (existe && entree.mode !== "vider") {
      for await (const document of lire(db, nom, entree)) {
        const sortant =
          entree.mode === "anonymiser" && arbre
            ? anonymiser(nom, entree, arbre, document, outils, statistiques)
            : document;
        await ecrivain.ecrire({ t: "doc", d: sortant });
        documents++;
      }
    }
    await ecrivain.ecrire({ t: "fin-collection", nom, documents });
    rapport.collections[nom] = documents;
    ajouter(rapport.clesRetirees, nom, statistiques.clesRetirees);
    ajouter(rapport.typesInattendus, nom, statistiques.typesInattendus);
  }
  await ecrivain.ecrire({ t: "fin", collections: noms.length });
  await ecrivain.vider();
  return rapport;
}
