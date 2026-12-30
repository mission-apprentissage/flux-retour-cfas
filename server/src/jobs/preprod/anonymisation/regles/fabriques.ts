import {
  adresseFictive,
  adresseReduite,
  adresseTypee,
  codePostalDeNaissanceReduit,
  Commune,
  numeroFictif,
  voieFictive,
} from "../adresses";
import type { Transformation } from "../arbre";
import {
  nouveauJeton,
  pseudonymiserEmail,
  pseudonymiserIne,
  pseudonymiserTelephone,
  telephoneNormalise,
  texteFixe,
} from "../contacts";
import type { Contexte } from "../contexte";
import { cleNom } from "../mots";

type Texte = string | null | undefined;
type Objet = Record<string, unknown>;

export const SEUIL_TEXTE_FREQUENT = 20;
const LONGUEUR_MINIMALE_NOM_DANS_IDENTIFIANT = 3;
const CIVILITE = /^\s*(m|mr|mme|mlle|monsieur|madame|mademoiselle)(\.|\s)+/i;
const VALEUR_RECUE = /,?\s*received\s+('[^']*'|"[^"]*"|\S+)/gi;

function absent(valeur: unknown): valeur is null | undefined {
  return valeur === null || valeur === undefined;
}

function estObjet(valeur: unknown): valeur is Objet {
  return typeof valeur === "object" && valeur !== null && !Array.isArray(valeur);
}

function texte(valeur: unknown): Texte {
  return typeof valeur === "string" ? valeur : undefined;
}

export function siChaine(regle: Transformation): Transformation {
  return (valeur, contexte, parent) => {
    if (absent(valeur)) {
      return valeur;
    }
    return typeof valeur === "string" ? regle(valeur, contexte, parent) : null;
  };
}

export const nom: Transformation = siChaine((valeur: string, { noms }) => noms.pseudonymiser(valeur));

export const dateDeNaissance: Transformation = (valeur, { identites, personne }) =>
  valeur instanceof Date
    ? identites.decalerDate(valeur, personne.nom, personne.prenom)
    : absent(valeur)
      ? valeur
      : null;

export const dateDeNaissanceTexte: Transformation = (valeur, { identites, personne }) =>
  absent(valeur) ? valeur : identites.decalerDateTexte(valeur, personne.nom, personne.prenom);

export const identifiantNormalise: Transformation = (valeur, { identites }) =>
  estObjet(valeur) && valeur.date_de_naissance instanceof Date
    ? identites.identifiantNormalise({
        nom: String(valeur.nom ?? ""),
        prenom: String(valeur.prenom ?? ""),
        date_de_naissance: valeur.date_de_naissance,
      })
    : absent(valeur)
      ? valeur
      : null;

export const emailJeune: Transformation = siChaine((valeur: string, { cle }) =>
  pseudonymiserEmail(cle, valeur, { pro: false })
);

export function emailPro(titulaire: (parent: Objet, contexte: Contexte) => Texte[] = () => []): Transformation {
  return siChaine((valeur: string, contexte, parent) =>
    pseudonymiserEmail(contexte.cle, valeur, {
      pro: true,
      noms: estObjet(parent) ? titulaire(parent, contexte) : [],
    })
  );
}

export const emailProDuParent = emailPro((parent) => [texte(parent.nom), texte(parent.prenom)]);

export const telephone: Transformation = siChaine((valeur: string, { cle }) => pseudonymiserTelephone(cle, valeur));

export const telephoneNormaliseFictif: Transformation = siChaine(
  (valeur: string, { cle }) => telephoneNormalise(pseudonymiserTelephone(cle, valeur)) ?? null
);

export const ine: Transformation = siChaine((valeur: string, { cle }) => pseudonymiserIne(cle, valeur));

export const texteLibre: Transformation = (valeur) => texteFixe(valeur);

export function texteFrequent(usage: string): Transformation {
  return siChaine((valeur: string, { distributions }) =>
    distributions.nombre(usage, valeur) >= SEUIL_TEXTE_FREQUENT ? valeur : texteFixe(valeur)
  );
}

export const messageDErreur: Transformation = siChaine((valeur: string) => valeur.replace(VALEUR_RECUE, ""));

export const jeton: Transformation = siChaine((valeur: string, { cle }) => nouveauJeton(cle, valeur));

export function tirage(usage: string): Transformation {
  return (valeur, { cle, distributions, personne }) =>
    valeur === "" ? valeur : distributions.tirer(cle, usage, valeur, personne.identite);
}

export const scalaires: Transformation = (valeur) => {
  if (absent(valeur)) {
    return valeur;
  }
  if (Array.isArray(valeur)) {
    return valeur.filter((element) => ["string", "number", "boolean"].includes(typeof element));
  }
  return typeof valeur === "object" && !(valeur instanceof Date) ? null : valeur;
};

export const adresseJeune: Transformation = (valeur, { cle, communes, personne }) =>
  adresseFictive(cle, communes, personne.identite, adresseTypee(valeur), personne.missionLocaleId);

export const adresseDeNaissance: Transformation = (valeur) => adresseReduite(adresseTypee(valeur));

export const codePostalDeNaissance: Transformation = siChaine((valeur: string) => codePostalDeNaissanceReduit(valeur));

export function communeTiree(contexte: Contexte, codePostal?: unknown): Commune | null {
  const { cle, communes, personne } = contexte;
  return communes.tirer(cle, personne.identite, {
    missionLocaleId: personne.missionLocaleId,
    codePostal: typeof codePostal === "string" ? codePostal : undefined,
  });
}

export function lieuTire(champ: "code_postal" | "code_insee" | "commune", codePostal: (parent: Objet) => unknown) {
  return siChaine((valeur: string, contexte, parent) =>
    valeur === "" ? valeur : (communeTiree(contexte, estObjet(parent) ? codePostal(parent) : null)?.[champ] ?? null)
  );
}

export const rueFictive: Transformation = siChaine((valeur: string, { cle, personne }) =>
  valeur === "" ? valeur : `${numeroFictif(cle, personne.identite)} ${voieFictive(cle, personne.identite)}`
);

function estParticulier(denomination: unknown): denomination is string {
  return typeof denomination === "string" && CIVILITE.test(denomination);
}

export const denominationEmployeur: Transformation = (valeur, { noms }) => {
  if (!estParticulier(valeur)) {
    return valeur;
  }
  const civilite = CIVILITE.exec(valeur)?.[0] ?? "";
  return civilite + noms.pseudonymiser(valeur.slice(civilite.length));
};

export const adresseEmployeur: Transformation = (valeur, { cle, communes }, parent) => {
  if (!estObjet(parent) || !estParticulier(parent.denomination)) {
    return valeur;
  }
  const identite = `employeur|${texte(parent.siret) ?? cleNom(parent.denomination)}`;
  return adresseFictive(cle, communes, identite, adresseTypee(valeur));
};

function contientUnNom(valeur: string, noms: Texte[]): boolean {
  const compacte = cleNom(valeur).replace(/[^a-z0-9]/g, "");
  return noms.some((nom) =>
    cleNom(nom)
      .split(/[^a-z0-9]+/)
      .some((mot) => mot.length >= LONGUEUR_MINIMALE_NOM_DANS_IDENTIFIANT && compacte.includes(mot))
  );
}

export function idErpApprenant(lire: (parent: Objet) => { source: unknown; ine: unknown }): Transformation {
  return siChaine((valeur: string, contexte, parent) => {
    const { cle, personne } = contexte;
    const { source, ine: ineReel } = estObjet(parent) ? lire(parent) : { source: undefined, ine: undefined };
    if (source === "DECA") {
      return cle.hex("id-erp", 16, valeur);
    }
    if (typeof ineReel === "string" && ineReel.trim() && valeur.trim().toUpperCase() === ineReel.trim().toUpperCase()) {
      return pseudonymiserIne(cle, ineReel);
    }
    if (contientUnNom(valeur, [personne.nom, personne.prenom])) {
      return cle.hex("id-erp", 16, valeur);
    }
    return valeur;
  });
}
