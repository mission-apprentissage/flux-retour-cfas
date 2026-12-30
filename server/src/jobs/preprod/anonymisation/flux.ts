import { once } from "node:events";
import type { Readable, Writable } from "node:stream";

import { BSON, type Document } from "mongodb";

export const MARQUEUR_FLUX = "tdb-preprod-anonymise";
export const VERSION_FLUX = 1;

export type IndexExporte = Document & { key: Document; name: string };

export type Trame =
  | { t: "flux"; marqueur: string; version: number; cree_le: Date }
  | { t: "collection"; nom: string; index: IndexExporte[] }
  | { t: "doc"; d: Document }
  | { t: "fin-collection"; nom: string; documents: number }
  | { t: "fin"; collections: number };

const TAILLE_ENTETE = 4;
const TAILLE_MAXIMALE_TRAME = 48 * 1024 * 1024;

export class EcrivainDeFlux {
  readonly #sortie: Writable;
  #erreur: Error | null = null;

  constructor(sortie: Writable) {
    this.#sortie = sortie;
    sortie.on("error", (erreur) => {
      this.#erreur = erreur;
    });
  }

  async ecrire(trame: Trame): Promise<void> {
    if (this.#erreur) {
      throw this.#erreur;
    }
    if (!this.#sortie.write(BSON.serialize(trame))) {
      await Promise.race([once(this.#sortie, "drain"), once(this.#sortie, "error")]);
    }
    if (this.#erreur) {
      throw this.#erreur;
    }
  }

  async vider(): Promise<void> {
    if (this.#erreur) {
      throw this.#erreur;
    }
    await new Promise<void>((resolve, reject) => {
      this.#sortie.write(Buffer.alloc(0), (erreur) => (erreur ? reject(erreur) : resolve()));
    });
  }
}

export async function* lireTrames(entree: Readable): AsyncGenerator<Trame> {
  let tampon = Buffer.alloc(0);
  for await (const morceau of entree) {
    tampon = tampon.length === 0 ? (morceau as Buffer) : Buffer.concat([tampon, morceau as Buffer]);
    let debut = 0;
    while (tampon.length - debut >= TAILLE_ENTETE) {
      const taille = tampon.readInt32LE(debut);
      if (taille < 5 || taille > TAILLE_MAXIMALE_TRAME) {
        throw new Error("Flux illisible : taille de trame invalide");
      }
      if (tampon.length - debut < taille) {
        break;
      }
      yield BSON.deserialize(tampon.subarray(debut, debut + taille)) as Trame;
      debut += taille;
    }
    tampon = debut === 0 ? tampon : tampon.subarray(debut);
  }
  if (tampon.length > 0) {
    throw new Error("Flux tronqué au milieu d'une trame");
  }
}
