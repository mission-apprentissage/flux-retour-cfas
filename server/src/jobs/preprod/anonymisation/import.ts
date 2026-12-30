import type { Readable } from "node:stream";

import { MongoServerError, type Db, type Document } from "mongodb";

import { lireTrames, MARQUEUR_FLUX, VERSION_FLUX, type IndexExporte, type Trame } from "./flux";

export const ENVIRONNEMENTS_IMPORT = ["preprod", "local", "test"];

const TAILLE_LOT_ECRITURE = 1000;
const NOM_DE_COLLECTION = /^[A-Za-z0-9_.-]{1,120}$/;
const NAMESPACE_NOT_FOUND = 26;

export type RapportImport = {
  collections: Record<string, number>;
  supprimees: string[];
};

export class FluxRefuse extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FluxRefuse";
  }
}

async function supprimer(db: Db, nom: string): Promise<void> {
  try {
    await db.collection(nom).drop();
  } catch (erreur) {
    if (!(erreur instanceof MongoServerError && erreur.code === NAMESPACE_NOT_FOUND)) {
      throw erreur;
    }
  }
}

class CollectionEnCours {
  readonly #db: Db;
  readonly nom: string;
  readonly index: IndexExporte[];
  #lot: Document[] = [];
  inseres = 0;

  constructor(db: Db, trame: Extract<Trame, { t: "collection" }>) {
    this.#db = db;
    this.nom = trame.nom;
    this.index = trame.index;
  }

  async ajouter(document: Document): Promise<void> {
    this.#lot.push(document);
    if (this.#lot.length >= TAILLE_LOT_ECRITURE) {
      await this.ecrire();
    }
  }

  async ecrire(): Promise<void> {
    if (this.#lot.length === 0) {
      return;
    }
    const { insertedCount } = await this.#db.collection(this.nom).insertMany(this.#lot, { ordered: true });
    this.inseres += insertedCount;
    this.#lot = [];
  }
}

export async function importerAnonymise({
  db,
  entree,
  env,
}: {
  db: Db;
  entree: Readable;
  env: string;
}): Promise<RapportImport> {
  if (!ENVIRONNEMENTS_IMPORT.includes(env)) {
    throw new FluxRefuse(`Import refusé dans l'environnement ${env}`);
  }
  const trames = lireTrames(entree);
  let premiere: IteratorResult<Trame>;
  try {
    premiere = await trames.next();
  } catch {
    throw new FluxRefuse("Import refusé : flux illisible");
  }
  if (
    premiere.done ||
    premiere.value.t !== "flux" ||
    premiere.value.marqueur !== MARQUEUR_FLUX ||
    premiere.value.version !== VERSION_FLUX
  ) {
    throw new FluxRefuse("Import refusé : le flux ne porte pas le marqueur d'anonymisation");
  }

  const rapport: RapportImport = { collections: {}, supprimees: [] };
  let courante: CollectionEnCours | null = null;
  let collectionsAnnoncees: number | null = null;

  for await (const trame of trames) {
    if (collectionsAnnoncees !== null) {
      throw new Error("Flux illisible : trame après la fin");
    }
    if (trame.t === "collection") {
      if (
        courante ||
        !NOM_DE_COLLECTION.test(trame.nom) ||
        trame.nom.startsWith("system.") ||
        trame.nom in rapport.collections
      ) {
        throw new Error("Flux illisible : en-tête de collection inattendu");
      }
      await supprimer(db, trame.nom);
      await db.createCollection(trame.nom);
      courante = new CollectionEnCours(db, trame);
    } else if (trame.t === "doc") {
      if (!courante) {
        throw new Error("Flux illisible : document hors collection");
      }
      await courante.ajouter(trame.d);
    } else if (trame.t === "fin-collection") {
      if (!courante || courante.nom !== trame.nom) {
        throw new Error("Flux illisible : fin de collection inattendue");
      }
      await courante.ecrire();
      if (courante.inseres !== trame.documents) {
        throw new Error(`Import incomplet : ${courante.nom}, ${courante.inseres} sur ${trame.documents}`);
      }
      if (courante.index.length > 0) {
        await db.collection(courante.nom).createIndexes(courante.index);
      }
      rapport.collections[courante.nom] = courante.inseres;
      courante = null;
    } else if (trame.t === "fin") {
      collectionsAnnoncees = trame.collections;
    } else {
      throw new Error("Flux illisible : trame inconnue");
    }
  }

  if (courante || collectionsAnnoncees !== Object.keys(rapport.collections).length) {
    throw new Error("Flux incomplet : la fin du flux manque");
  }

  const presentes = await db.listCollections({}, { nameOnly: true }).toArray();
  for (const { name } of presentes) {
    if (!(name in rapport.collections) && !name.startsWith("system.")) {
      await supprimer(db, name);
      rapport.supprimees.push(name);
    }
  }
  rapport.supprimees.sort();

  for (const [nom, attendus] of Object.entries(rapport.collections)) {
    const enBase = await db.collection(nom).estimatedDocumentCount();
    if (enBase !== attendus) {
      throw new Error(`Import incomplet : ${nom}, ${enBase} en base pour ${attendus} reçus`);
    }
  }
  return rapport;
}
