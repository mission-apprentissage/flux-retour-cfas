import type { IIdentifiantNormalise } from "shared/models/parts/identifiantNormalise";

import { jourMetier } from "@/common/utils/dateUtils";
import { normalisePersonIdentifiant } from "@/common/utils/identifiantUtils";

import { Cle } from "./cle";
import { PseudonymeurNoms, cleNom } from "./mots";

export const FENETRE_DECALAGE_JOURS = 182;
const JOUR_MS = 86_400_000;

const DATE_SEULE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_HEURE = /^(\d{4})-(\d{2})-(\d{2})(T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)$/;

type Texte = string | null | undefined;

function estDate(valeur: unknown): valeur is Date {
  return valeur instanceof Date && !Number.isNaN(valeur.getTime());
}

export function jourDeNaissance(date: Date | null | undefined): string {
  return estDate(date) ? jourMetier(date).toISOString().slice(0, 10) : "";
}

export function lireDateTexte(valeur: unknown): Date | null {
  if (estDate(valeur)) {
    return valeur;
  }
  if (typeof valeur !== "string" || !(DATE_SEULE.test(valeur) || DATE_HEURE.test(valeur))) {
    return null;
  }
  const date = new Date(valeur);
  return estDate(date) ? date : null;
}

export function cleIdentite(nom: Texte, prenom: Texte, dateNaissance: Date | null | undefined): string {
  return [cleNom(nom), cleNom(prenom), jourDeNaissance(dateNaissance)].join("|");
}

export class Identites {
  readonly #cle: Cle;
  readonly noms: PseudonymeurNoms;

  constructor(cle: Cle, noms: PseudonymeurNoms) {
    this.#cle = cle;
    this.noms = noms;
  }

  decalageJours(nom: Texte, prenom: Texte): number {
    const tirage = this.#cle.entier("decalage", 2 * FENETRE_DECALAGE_JOURS, cleNom(nom), cleNom(prenom));
    return tirage < FENETRE_DECALAGE_JOURS ? tirage - FENETRE_DECALAGE_JOURS : tirage - FENETRE_DECALAGE_JOURS + 1;
  }

  decalerDate<T extends Date | null | undefined>(date: T, nom: Texte, prenom: Texte): T {
    if (!estDate(date)) {
      return date;
    }
    return new Date(date.getTime() + this.decalageJours(nom, prenom) * JOUR_MS) as T;
  }

  decalerDateTexte(valeur: unknown, nom: Texte, prenom: Texte): string | Date | null {
    if (estDate(valeur)) {
      return this.decalerDate(valeur, nom, prenom);
    }
    if (typeof valeur !== "string") {
      return null;
    }
    const morceaux = DATE_SEULE.exec(valeur) ?? DATE_HEURE.exec(valeur);
    if (!morceaux) {
      return null;
    }
    const [, annee, mois, jour, suite = ""] = morceaux;
    const decalee = new Date(
      Date.UTC(Number(annee), Number(mois) - 1, Number(jour)) + this.decalageJours(nom, prenom) * JOUR_MS
    );
    return decalee.toISOString().slice(0, 10) + suite;
  }

  identifiantNormalise(identifiant: IIdentifiantNormalise): IIdentifiantNormalise {
    return normalisePersonIdentifiant({
      nom: this.noms.pseudonymiser(identifiant.nom),
      prenom: this.noms.pseudonymiser(identifiant.prenom),
      date_de_naissance: this.decalerDate(identifiant.date_de_naissance, identifiant.nom, identifiant.prenom),
    });
  }
}
