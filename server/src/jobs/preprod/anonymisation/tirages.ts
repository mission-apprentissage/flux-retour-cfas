import { Cle, Partie } from "./cle";

type Compte = { cle: string; valeur: unknown; nombre: number };

function comparer(a: Compte, b: Compte): number {
  return a.cle < b.cle ? -1 : a.cle > b.cle ? 1 : 0;
}

export class Distributions {
  readonly #comptes = new Map<string, Map<string, Compte>>();
  readonly #figees = new Map<string, { comptes: Compte[]; total: number }>();

  compter(usage: string, valeur: unknown): void {
    if (valeur === null || valeur === undefined) {
      return;
    }
    this.#figees.delete(usage);
    const comptes = this.#comptes.get(usage) ?? new Map<string, Compte>();
    this.#comptes.set(usage, comptes);
    const cle = JSON.stringify(valeur);
    const existant = comptes.get(cle);
    comptes.set(cle, { cle, valeur, nombre: (existant?.nombre ?? 0) + 1 });
  }

  #figee(usage: string) {
    const existante = this.#figees.get(usage);
    if (existante) {
      return existante;
    }
    const comptes = [...(this.#comptes.get(usage)?.values() ?? [])].sort(comparer);
    const figee = { comptes, total: comptes.reduce((somme, { nombre }) => somme + nombre, 0) };
    this.#figees.set(usage, figee);
    return figee;
  }

  tirer<T>(cle: Cle, usage: string, valeurReelle: T, ...parties: Partie[]): T {
    if (valeurReelle === null || valeurReelle === undefined) {
      return valeurReelle;
    }
    const { comptes, total } = this.#figee(usage);
    if (total === 0) {
      throw new Error(`Aucune valeur observée pour le tirage ${usage}`);
    }
    let seuil = cle.fraction(`tirage-${usage}`, ...parties) * total;
    for (const { valeur, nombre } of comptes) {
      if (seuil < nombre) {
        return valeur as T;
      }
      seuil -= nombre;
    }
    return comptes[comptes.length - 1].valeur as T;
  }

  nombre(usage: string, valeur: unknown): number {
    if (valeur === null || valeur === undefined) {
      return 0;
    }
    return this.#comptes.get(usage)?.get(JSON.stringify(valeur))?.nombre ?? 0;
  }

  resume(): Record<string, Record<string, number>> {
    return Object.fromEntries(
      [...this.#comptes.entries()].map(([usage, comptes]) => [
        usage,
        Object.fromEntries([...comptes.values()].map(({ cle, nombre }) => [cle, nombre])),
      ])
    );
  }
}
