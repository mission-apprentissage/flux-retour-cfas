import { randomBytes } from "node:crypto";

import { normalizePhoneNumber } from "@/common/services/brevo/whatsapp/phone";
import { hash } from "@/common/utils/passwordUtils";

import { Cle } from "./cle";
import { cleNom } from "./mots";

export const DOMAINE_ANONYME = "anonyme.invalid";
export const DOMAINES_GARDES = ["beta.gouv.fr"];
export const PREFIXE_EMAIL = "anon-";
export const PLAGES_TELEPHONE_FICTIF = ["019900", "026191", "035301", "046571", "053649"];
export const TEXTE_ANONYMISE = "Texte anonymisé";

const LONGUEUR_MINIMALE_NOM_DANS_DOMAINE = 3;
const NUMEROS_PAR_PLAGE = 10_000;
const LETTRES = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

type Texte = string | null | undefined;

function estVide(valeur: unknown): valeur is null | undefined | "" {
  return valeur === null || valeur === undefined || valeur === "";
}

export function estEmailGarde(email: string): boolean {
  const domaine = email.trim().toLowerCase().split("@")[1] ?? "";
  return DOMAINES_GARDES.includes(domaine);
}

function domaineContientUnNom(domaine: string, noms: Texte[]): boolean {
  const domaineCompact = cleNom(domaine).replace(/[^a-z0-9]/g, "");
  return noms.some((nom) =>
    cleNom(nom)
      .split(/[^a-z0-9]+/)
      .some((mot) => mot.length >= LONGUEUR_MINIMALE_NOM_DANS_DOMAINE && domaineCompact.includes(mot))
  );
}

export function pseudonymiserEmail<T extends Texte>(
  cle: Cle,
  email: T,
  options: { pro: boolean; noms?: Texte[] }
): T | string {
  if (typeof email !== "string" || estVide(email)) {
    return email;
  }
  const normalise = email.trim().toLowerCase();
  if (estEmailGarde(normalise)) {
    return email;
  }
  const domaine = normalise.includes("@") ? normalise.slice(normalise.lastIndexOf("@") + 1) : "";
  const domaineFictif =
    options.pro && domaine && !domaineContientUnNom(domaine, options.noms ?? []) ? domaine : DOMAINE_ANONYME;
  return `${PREFIXE_EMAIL}${cle.hex("email", 16, normalise)}@${domaineFictif}`;
}

export function pseudonymiserTelephone<T>(cle: Cle, telephone: T): T | string {
  if (estVide(telephone)) {
    return telephone;
  }
  const texte = String(telephone);
  const reference = normalizePhoneNumber(texte, { silent: true }) ?? texte.replace(/\D/g, "");
  const tirage = cle.entier("telephone", PLAGES_TELEPHONE_FICTIF.length * NUMEROS_PAR_PLAGE, reference);
  const plage = PLAGES_TELEPHONE_FICTIF[Math.floor(tirage / NUMEROS_PAR_PLAGE)];
  return plage + String(tirage % NUMEROS_PAR_PLAGE).padStart(4, "0");
}

export function telephoneNormalise(telephone: Texte): string | null {
  return normalizePhoneNumber(telephone, { silent: true });
}

export function pseudonymiserIne<T>(cle: Cle, ine: T): T | string {
  if (estVide(ine)) {
    return ine;
  }
  const reference = String(ine).trim().toUpperCase();
  return cle.chiffres("ine", 10, reference) + LETTRES[cle.entier("ine-lettre", LETTRES.length, reference)];
}

export function texteFixe<T>(valeur: T): T | string {
  return estVide(valeur) ? valeur : TEXTE_ANONYMISE;
}

export function nouveauJeton<T>(cle: Cle, jeton: T): T | string {
  return estVide(jeton) ? jeton : cle.hex("jeton", 64, String(jeton));
}

let motDePasseInutilisable: string | undefined;

export function hashInutilisable(): string {
  motDePasseInutilisable ??= hash(randomBytes(32).toString("hex"));
  return motDePasseInutilisable;
}
