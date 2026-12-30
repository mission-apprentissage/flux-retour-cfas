import type { Contexte } from "./contexte";

type SchemaJson = {
  bsonType?: string | string[];
  properties?: Record<string, SchemaJson>;
  items?: SchemaJson;
  anyOf?: SchemaJson[];
  oneOf?: SchemaJson[];
  additionalProperties?: boolean | SchemaJson;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Transformation = (valeur: any, contexte: Contexte, parent: any) => unknown;
export type Regle = "garder" | "vider" | Transformation;
export type Regles = Record<string, Regle>;

type Noeud =
  | { type: "objet"; proprietes: Map<string, Noeud>; libre: boolean }
  | { type: "dictionnaire"; valeurs: Noeud }
  | { type: "tableau"; element: Noeud }
  | { type: "feuille" };

export type NoeudCompile = {
  chemin: string;
  regle?: Regle;
  proprietes?: Map<string, NoeudCompile>;
  valeurs?: NoeudCompile;
  element?: NoeudCompile;
  clesPermises?: ReadonlySet<string>;
};

export type Arbre = {
  racine: NoeudCompile;
  feuilles: string[];
  nonClassees: string[];
  libresSansRegle: string[];
};

export type Statistiques = {
  clesRetirees: Map<string, number>;
  typesInattendus: Map<string, number>;
};

export class ErreurDeRegle extends Error {
  readonly chemin: string;

  constructor(chemin: string) {
    super(`Règle d'anonymisation en échec sur ${chemin}`);
    this.name = "ErreurDeRegle";
    this.chemin = chemin;
  }
}

export function nouvellesStatistiques(): Statistiques {
  return { clesRetirees: new Map(), typesInattendus: new Map() };
}

function incrementer(compteur: Map<string, number>, cle: string) {
  compteur.set(cle, (compteur.get(cle) ?? 0) + 1);
}

function branches(schema: SchemaJson): SchemaJson[] {
  const union = schema.anyOf ?? schema.oneOf;
  if (union) {
    return union.flatMap(branches);
  }
  return schema.bsonType === "null" ? [] : [schema];
}

function versNoeud(schema: SchemaJson): Noeud {
  const toutes = branches(schema);
  const objets = toutes.filter(
    (branche) =>
      branche.properties !== undefined ||
      branche.bsonType === "object" ||
      (Array.isArray(branche.bsonType) && branche.bsonType.includes("object"))
  );
  const dictionnaires = objets.filter(
    (objet) => objet.properties === undefined && typeof objet.additionalProperties === "object"
  );
  if (dictionnaires.length > 0 && dictionnaires.length === objets.length) {
    return {
      type: "dictionnaire",
      valeurs: versNoeud({ anyOf: dictionnaires.map((objet) => objet.additionalProperties as SchemaJson) }),
    };
  }
  if (objets.length > 0) {
    const enfants = new Map<string, SchemaJson[]>();
    for (const objet of objets) {
      for (const [cle, enfant] of Object.entries(objet.properties ?? {})) {
        enfants.set(cle, [...(enfants.get(cle) ?? []), enfant]);
      }
    }
    return {
      type: "objet",
      libre: objets.some((objet) => objet.additionalProperties !== false),
      proprietes: new Map([...enfants.entries()].map(([cle, schemas]) => [cle, versNoeud({ anyOf: schemas })])),
    };
  }
  const tableaux = toutes.filter((branche) => branche.items !== undefined);
  if (tableaux.length > 0) {
    return { type: "tableau", element: versNoeud({ anyOf: tableaux.map((tableau) => tableau.items as SchemaJson) }) };
  }
  return { type: "feuille" };
}

const joindre = (chemin: string, cle: string) => (chemin ? `${chemin}.${cle}` : cle);

export function compilerArbre(schema: object, regles: Regles): Arbre {
  const feuilles: string[] = [];
  const nonClassees: string[] = [];
  const libresSansRegle: string[] = [];

  const compiler = (noeud: Noeud, chemin: string, defaut: Regle | undefined): NoeudCompile => {
    const exacte = regles[chemin];
    if (exacte !== undefined && !(exacte === "garder" && noeud.type !== "feuille")) {
      return noeud.type === "objet" && !noeud.libre
        ? { chemin, regle: exacte, clesPermises: new Set(noeud.proprietes.keys()) }
        : { chemin, regle: exacte };
    }
    const herite = exacte ?? defaut;
    if (noeud.type === "feuille") {
      feuilles.push(chemin);
      if (herite === undefined) {
        nonClassees.push(chemin);
      }
      return { chemin, regle: herite };
    }
    if (noeud.type === "tableau") {
      return { chemin, element: compiler(noeud.element, `${chemin}[]`, herite) };
    }
    if (noeud.type === "dictionnaire") {
      return { chemin, valeurs: compiler(noeud.valeurs, joindre(chemin, "*"), herite) };
    }
    if (noeud.libre && noeud.proprietes.size === 0) {
      libresSansRegle.push(chemin);
    }
    return {
      chemin,
      proprietes: new Map(
        [...noeud.proprietes.entries()].map(([cle, enfant]) => [cle, compiler(enfant, joindre(chemin, cle), herite)])
      ),
    };
  };

  const racine = compiler(versNoeud(schema as SchemaJson), "", undefined);
  return { racine, feuilles, nonClassees, libresSansRegle };
}

function estObjetSimple(valeur: unknown): valeur is Record<string, unknown> {
  if (valeur === null || typeof valeur !== "object") {
    return false;
  }
  const prototype = Object.getPrototypeOf(valeur);
  return prototype === Object.prototype || prototype === null;
}

const CLE_AFFICHABLE = /^[A-Za-z0-9_$]{1,64}$/;

function restreindreAuSchema(noeud: NoeudCompile, resultat: unknown, statistiques: Statistiques): unknown {
  const { clesPermises } = noeud;
  if (!clesPermises || !estObjetSimple(resultat)) {
    return resultat;
  }
  const sortie: Record<string, unknown> = {};
  for (const [cle, valeur] of Object.entries(resultat)) {
    if (clesPermises.has(cle)) {
      sortie[cle] = valeur;
    } else {
      incrementer(statistiques.clesRetirees, joindre(noeud.chemin, CLE_AFFICHABLE.test(cle) ? cle : "<clé>"));
    }
  }
  return sortie;
}

function parcourir(
  noeud: NoeudCompile,
  valeur: unknown,
  contexte: Contexte,
  parent: unknown,
  statistiques: Statistiques
): unknown {
  const { regle } = noeud;
  if (regle === "vider") {
    return undefined;
  }
  if (typeof regle === "function") {
    let resultat: unknown;
    try {
      resultat = regle(valeur, contexte, parent);
    } catch {
      throw new ErreurDeRegle(noeud.chemin);
    }
    return restreindreAuSchema(noeud, resultat, statistiques);
  }
  if (valeur === null || valeur === undefined) {
    return valeur;
  }
  if (regle === "garder") {
    if (estObjetSimple(valeur) || Array.isArray(valeur)) {
      incrementer(statistiques.typesInattendus, noeud.chemin);
      return undefined;
    }
    return valeur;
  }
  if (noeud.element) {
    if (!Array.isArray(valeur)) {
      incrementer(statistiques.typesInattendus, noeud.chemin);
      return undefined;
    }
    const element = noeud.element;
    return valeur
      .map((item) => parcourir(element, item, contexte, parent, statistiques))
      .filter((item) => item !== undefined);
  }
  if (noeud.valeurs) {
    if (!estObjetSimple(valeur)) {
      incrementer(statistiques.typesInattendus, noeud.chemin);
      return undefined;
    }
    const valeurs = noeud.valeurs;
    const sortie: Record<string, unknown> = {};
    for (const [cle, enfant] of Object.entries(valeur)) {
      if (!CLE_AFFICHABLE.test(cle)) {
        incrementer(statistiques.clesRetirees, joindre(noeud.chemin, "<clé>"));
        continue;
      }
      const resultat = parcourir(valeurs, enfant, contexte, valeur, statistiques);
      if (resultat !== undefined) {
        sortie[cle] = resultat;
      }
    }
    return sortie;
  }
  if (noeud.proprietes) {
    if (!estObjetSimple(valeur)) {
      incrementer(statistiques.typesInattendus, noeud.chemin);
      return undefined;
    }
    const sortie: Record<string, unknown> = {};
    for (const [cle, enfant] of Object.entries(valeur)) {
      const noeudEnfant = noeud.proprietes.get(cle);
      if (!noeudEnfant) {
        incrementer(statistiques.clesRetirees, joindre(noeud.chemin, CLE_AFFICHABLE.test(cle) ? cle : "<clé>"));
        continue;
      }
      const resultat = parcourir(noeudEnfant, enfant, contexte, valeur, statistiques);
      if (resultat !== undefined) {
        sortie[cle] = resultat;
      }
    }
    return sortie;
  }
  throw new Error(`Feuille non classée : ${noeud.chemin}`);
}

export function anonymiserDocument(
  arbre: Arbre,
  document: Record<string, unknown>,
  contexte: Contexte,
  statistiques: Statistiques
): Record<string, unknown> {
  return parcourir(arbre.racine, document, contexte, null, statistiques) as Record<string, unknown>;
}

export function prefixer(regles: Regles, prefixe: string): Regles {
  return Object.fromEntries(Object.entries(regles).map(([chemin, regle]) => [joindre(prefixe, chemin), regle]));
}
