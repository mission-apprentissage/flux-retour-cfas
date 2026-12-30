import { TableCommunes } from "./adresses";
import { Cle } from "./cle";
import { cleIdentite, Identites } from "./identite";
import { PseudonymeurNoms } from "./mots";
import { Distributions } from "./tirages";

type Texte = string | null | undefined;

export type Personne = {
  nom: Texte;
  prenom: Texte;
  dateNaissance: Date | null | undefined;
  identite: string;
  missionLocaleId: number | null | undefined;
};

export type Outils = {
  cle: Cle;
  noms: PseudonymeurNoms;
  identites: Identites;
  communes: TableCommunes;
  distributions: Distributions;
};

export type Contexte = Outils & {
  document: Record<string, unknown>;
  personne: Personne;
};

export function creerOutils(
  secret: string,
  communes = new TableCommunes(),
  distributions = new Distributions()
): Outils {
  const cle = new Cle(secret);
  const noms = new PseudonymeurNoms(cle);
  return { cle, noms, identites: new Identites(cle, noms), communes, distributions };
}

export function personne(
  nom: Texte,
  prenom: Texte,
  dateNaissance: Date | null | undefined,
  missionLocaleId?: number | null
): Personne {
  return { nom, prenom, dateNaissance, identite: cleIdentite(nom, prenom, dateNaissance), missionLocaleId };
}

export const PERSONNE_ABSENTE: Personne = personne(null, null, null);
