import { ObjectId } from "mongodb";
import RandExp from "randexp";
import { zodToMongoSchema } from "shared";

import { modelDescriptors } from "@/common/model/collections";
import type { NoeudCompile, Regle } from "@/jobs/preprod/anonymisation/arbre";
import { arbreDe } from "@/jobs/preprod/anonymisation/registre";

export const SECRET_DE_TEST = "secret-de-test-assez-long-pour-la-cle-hmac";
export const CLE_INCONNUE = "cle_inconnue";
const JOUR_MS = 86_400_000;

type SchemaJson = {
  bsonType?: string | string[];
  properties?: Record<string, SchemaJson>;
  items?: SchemaJson;
  anyOf?: SchemaJson[];
  oneOf?: SchemaJson[];
  additionalProperties?: boolean | SchemaJson;
  enum?: unknown[];
  pattern?: string;
  minimum?: number;
  maximum?: number;
  not?: SchemaJson;
};

export type Sentinelle = { chemin: string; valeur: string; inconnue: boolean };

const PASSE_PLAT_ATTENDU: Record<string, RegExp[]> = {
  effectifs: [/^apprenant\.adresse\.(commune|bassinEmploi)$/],
  effectifsArchive: [/^apprenant\.adresse\.(commune|bassinEmploi)$/],
  effectifsQueue: [/^periode_formation$/],
  "*": [
    /^(effectif_snapshot\.)?id_erp_apprenant$/,
    /^(effectif_snapshot\.)?contrats\[\]\.(denomination|adresse\..+)$/,
    /(^|\.)validation_errors\[\]\.message$/,
  ],
};

function branches(schema: SchemaJson): SchemaJson[] {
  const union = schema.anyOf ?? schema.oneOf;
  if (union) {
    return union.flatMap(branches);
  }
  return schema.bsonType === "null" || schema.not ? [] : [schema];
}

const joindre = (chemin: string, cle: string) => (chemin ? `${chemin}.${cle}` : cle);

export class GenerateurDeSentinelles {
  #numero = 0;
  readonly sentinelles: Sentinelle[] = [];

  #chaine(chemin: string, inconnue = false): string {
    const valeur = `zqsentinelle${++this.#numero}x`;
    this.sentinelles.push({ chemin, valeur, inconnue });
    return valeur;
  }

  documentsDe(collection: string): Record<string, unknown>[] {
    const descripteur = modelDescriptors.find(({ collectionName }) => collectionName === collection);
    return branches(zodToMongoSchema(descripteur!.zod) as SchemaJson).map(
      (branche) => this.#generer(branche, "") as Record<string, unknown>
    );
  }

  sentinellesDe(document: unknown): Sentinelle[] {
    const texte = JSON.stringify(document);
    return this.sentinelles.filter(({ valeur }) => texte.includes(`"${valeur}"`));
  }

  #generer(schema: SchemaJson, chemin: string): unknown {
    const [branche] = branches(schema);
    if (!branche) {
      return null;
    }
    if (branche.properties) {
      const objet: Record<string, unknown> = Object.fromEntries(
        Object.entries(branche.properties).map(([cle, enfant]) => [cle, this.#generer(enfant, joindre(chemin, cle))])
      );
      objet[CLE_INCONNUE] = this.#chaine(joindre(chemin, CLE_INCONNUE), true);
      return objet;
    }
    if (typeof branche.additionalProperties === "object") {
      return {
        k1: this.#generer(branche.additionalProperties, joindre(chemin, "*")),
        "clé invalide": this.#chaine(joindre(chemin, "*"), true),
      };
    }
    if (branche.items) {
      return [this.#generer(branche.items, `${chemin}[]`)];
    }
    const valeursPossibles = (branche.enum ?? []).filter((valeur) => valeur !== null);
    if (valeursPossibles.length > 0) {
      return valeursPossibles[0];
    }
    const type = [branche.bsonType ?? "unknown"].flat().find((bsonType) => bsonType !== "null");
    switch (type) {
      case "string":
        return branche.pattern ? new RandExp(branche.pattern).gen() : this.#chaine(chemin);
      case "int":
      case "long":
      case "double":
      case "number":
      case "decimal": {
        const grand = 7_000_000 + ++this.#numero;
        return branche.maximum !== undefined && grand > branche.maximum ? (branche.minimum ?? 0) : grand;
      }
      case "bool":
        return true;
      case "date":
        return new Date(Date.UTC(2004, 0, 1) + ++this.#numero * JOUR_MS);
      case "objectId":
        return new ObjectId();
      case "object":
        return {};
      default:
        return this.#chaine(chemin);
    }
  }
}

function reglesCompilees(noeud: NoeudCompile, regles = new Map<string, Regle>()): Map<string, Regle> {
  if (noeud.regle !== undefined) {
    regles.set(noeud.chemin, noeud.regle);
  }
  for (const enfant of [...(noeud.proprietes?.values() ?? []), noeud.valeurs, noeud.element]) {
    if (enfant) {
      reglesCompilees(enfant, regles);
    }
  }
  return regles;
}

function regleQuiGouverne(regles: Map<string, Regle>, chemin: string): Regle | undefined {
  for (let prefixe = chemin; prefixe; ) {
    const regle = regles.get(prefixe);
    if (regle !== undefined) {
      return regle;
    }
    const coupure = Math.max(prefixe.lastIndexOf("."), prefixe.endsWith("[]") ? prefixe.length - 2 : -1);
    prefixe = coupure > 0 ? prefixe.slice(0, coupure) : "";
  }
  return regles.get("");
}

export function verifierSortie(collection: string, sentinelles: Sentinelle[], sortie: unknown) {
  const regles = reglesCompilees(arbreDe(collection).racine);
  const passePlat = [...(PASSE_PLAT_ATTENDU[collection] ?? []), ...PASSE_PLAT_ATTENDU["*"]];
  const texte = JSON.stringify(sortie);
  const gardee = (chemin: string) => regleQuiGouverne(regles, chemin) === "garder";

  return {
    fuites: sentinelles
      .filter(
        ({ chemin, valeur, inconnue }) =>
          texte.includes(valeur) && (inconnue || (!gardee(chemin) && !passePlat.some((motif) => motif.test(chemin))))
      )
      .map(({ chemin }) => chemin),
    gardeesPerdues: sentinelles
      .filter(({ chemin, valeur, inconnue }) => !inconnue && gardee(chemin) && !texte.includes(valeur))
      .map(({ chemin }) => chemin),
  };
}
