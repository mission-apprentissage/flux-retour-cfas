import { dedupNom } from "@/common/utils/mongoUtils";

import { Cle, Partie } from "./cle";

const ATTAQUES = [
  "b",
  "c",
  "d",
  "f",
  "g",
  "j",
  "l",
  "m",
  "n",
  "p",
  "r",
  "s",
  "t",
  "v",
  "z",
  "ch",
  "br",
  "cr",
  "dr",
  "fr",
  "gr",
  "pr",
  "tr",
  "vr",
  "bl",
  "cl",
  "fl",
  "gl",
  "pl",
  "",
];
const VOYELLES = ["a", "e", "i", "o", "u", "ou"];
const CODAS = ["", "", "", "n", "r", "s", "l", "x"];

const ACCENTS: Record<string, string[]> = {
  a: ["à", "â", "ä", "á"],
  e: ["é", "è", "ê", "ë"],
  i: ["î", "ï", "í", "ì"],
  o: ["ô", "ö", "ó", "ò"],
  u: ["ù", "û", "ü", "ú"],
};
const CHOIX_PAR_VOYELLE = 5;
const ESSAIS_MAXIMUM = 1000;

const SEGMENTS = /([\p{L}\p{M}]+)|(\p{N}+)/gu;

type Casse = "majuscules" | "minuscules" | "capitale";

function casseDe(mot: string): Casse {
  const majuscules = mot.toUpperCase();
  const minuscules = mot.toLowerCase();
  if (majuscules === minuscules) {
    return "capitale";
  }
  if (mot === majuscules) {
    return "majuscules";
  }
  if (mot === minuscules) {
    return "minuscules";
  }
  return "capitale";
}

function appliquerCasse(mot: string, casse: Casse): string {
  if (casse === "majuscules") {
    return mot.toUpperCase();
  }
  if (casse === "minuscules") {
    return mot;
  }
  return mot.charAt(0).toUpperCase() + mot.slice(1);
}

export function cleNom(valeur: string | null | undefined): string {
  return dedupNom((valeur ?? "").normalize().toLowerCase());
}

function formeDe(mot: string): string {
  return mot.normalize().toUpperCase().toLowerCase();
}

export function motFictifLibre(cle: Cle, usage: string, ...parties: Partie[]): string {
  const octets = cle.octets(usage, ...parties);
  const syllabes = 3 + (octets[0] % 2);
  let mot = "";
  for (let index = 0; index < syllabes; index++) {
    mot += ATTAQUES[octets[1 + 3 * index] % ATTAQUES.length];
    mot += VOYELLES[octets[2 + 3 * index] % VOYELLES.length];
    if (index === syllabes - 1 || octets[3 + 3 * index] % 4 === 0) {
      mot += CODAS[octets[3 + 3 * index] % CODAS.length];
    }
  }
  return mot;
}

function positionsVoyelles(mot: string): number[] {
  const positions: number[] = [];
  for (let index = 0; index < mot.length; index++) {
    if (ACCENTS[mot[index]]) {
      positions.push(index);
    }
  }
  return positions;
}

function nombreDeVariantes(base: string): number {
  return CHOIX_PAR_VOYELLE ** positionsVoyelles(base).length;
}

function variante(base: string, indice: number): string {
  const lettres = base.split("");
  let reste = indice;
  for (const position of positionsVoyelles(base)) {
    const choix = reste % CHOIX_PAR_VOYELLE;
    reste = Math.floor(reste / CHOIX_PAR_VOYELLE);
    if (choix > 0) {
      lettres[position] = ACCENTS[lettres[position]][choix - 1];
    }
  }
  return lettres.join("");
}

type Entree = { base: string; variantes: Map<string, number>; indicesPris: Set<number> };

export class PseudonymeurNoms {
  readonly #cle: Cle;
  readonly #parBase = new Map<string, Entree>();
  readonly #basesPrises = new Set<string>();
  readonly #chiffres = new Map<string, string>();

  constructor(cle: Cle) {
    this.#cle = cle;
  }

  get taille(): number {
    return this.#parBase.size;
  }

  #entree(cleBase: string): Entree {
    const existante = this.#parBase.get(cleBase);
    if (existante) {
      return existante;
    }
    for (let essai = 0; essai < ESSAIS_MAXIMUM; essai++) {
      const base = motFictifLibre(this.#cle, "mot", cleBase, essai);
      if (!this.#basesPrises.has(base)) {
        this.#basesPrises.add(base);
        const entree = { base, variantes: new Map<string, number>(), indicesPris: new Set([0]) };
        this.#parBase.set(cleBase, entree);
        return entree;
      }
    }
    throw new Error("Table des mots fictifs saturée");
  }

  #indiceVariante(entree: Entree, cleBase: string, forme: string): number {
    if (forme === cleBase) {
      return 0;
    }
    const existant = entree.variantes.get(forme);
    if (existant !== undefined) {
      return existant;
    }
    const nombre = nombreDeVariantes(entree.base);
    if (entree.indicesPris.size >= nombre) {
      throw new Error("Variantes accentuées épuisées");
    }
    let indice = 1 + this.#cle.entier("variante", nombre - 1, forme);
    while (entree.indicesPris.has(indice)) {
      indice = indice + 1 >= nombre ? 1 : indice + 1;
    }
    entree.indicesPris.add(indice);
    entree.variantes.set(forme, indice);
    return indice;
  }

  #mot(mot: string): string {
    const cleBase = cleNom(mot);
    const entree = this.#entree(cleBase);
    const indice = this.#indiceVariante(entree, cleBase, formeDe(mot));
    return appliquerCasse(variante(entree.base, indice), casseDe(mot));
  }

  #nombre(nombre: string): string {
    const existant = this.#chiffres.get(nombre);
    if (existant) {
      return existant;
    }
    const fictif = this.#cle.chiffres("chiffres", nombre.length, nombre);
    this.#chiffres.set(nombre, fictif);
    return fictif;
  }

  pseudonymiser(valeur: string): string {
    return valeur.replace(SEGMENTS, (_, mot: string | undefined, nombre: string | undefined) =>
      mot ? this.#mot(mot) : this.#nombre(nombre ?? "")
    );
  }

  pseudonymiserOptionnel<T extends string | null | undefined>(valeur: T): T {
    return (typeof valeur === "string" && valeur !== "" ? this.pseudonymiser(valeur) : valeur) as T;
  }
}
