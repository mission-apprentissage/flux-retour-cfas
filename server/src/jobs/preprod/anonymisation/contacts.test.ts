import { INE_REGEX } from "shared/constants/validations";
import { extensions } from "shared/models/parts/zodPrimitives";
import { describe, expect, it } from "vitest";

import { compare, isTooWeak } from "@/common/utils/passwordUtils";

import { Cle } from "./cle";
import {
  DOMAINE_ANONYME,
  PLAGES_TELEPHONE_FICTIF,
  TEXTE_ANONYMISE,
  hashInutilisable,
  nouveauJeton,
  pseudonymiserEmail,
  pseudonymiserIne,
  pseudonymiserTelephone,
  telephoneNormalise,
  texteFixe,
} from "./contacts";

const cle = new Cle("secret-de-test-assez-long-pour-la-cle-hmac");

describe("pseudonymiserEmail", () => {
  it("garde le domaine d'un pro sauf s'il contient son nom", () => {
    expect(pseudonymiserEmail(cle, "Jean.Dupont@cfa-exemple.fr", { pro: true, noms: ["Dupont", "Jean"] })).toMatch(
      /^anon-[0-9a-f]{16}@cfa-exemple\.fr$/
    );
    expect(pseudonymiserEmail(cle, "contact@dupont-conseil.fr", { pro: true, noms: ["Dupont", "Jean"] })).toMatch(
      new RegExp(`^anon-[0-9a-f]{16}@${DOMAINE_ANONYME}$`)
    );
  });

  it("met les jeunes et les adresses sans domaine dans le domaine anonyme", () => {
    expect(pseudonymiserEmail(cle, "lea@gmail.com", { pro: false })).toMatch(/@anonyme\.invalid$/);
    expect(pseudonymiserEmail(cle, "pas-une-adresse", { pro: true })).toMatch(/@anonyme\.invalid$/);
  });

  it("garde beta.gouv.fr, null et la chaîne vide", () => {
    expect(pseudonymiserEmail(cle, "prenom.nom@beta.gouv.fr", { pro: true })).toBe("prenom.nom@beta.gouv.fr");
    expect(pseudonymiserEmail(cle, null, { pro: true })).toBeNull();
    expect(pseudonymiserEmail(cle, "", { pro: true })).toBe("");
  });

  it("donne le même pseudonyme quelle que soit la casse", () => {
    expect(pseudonymiserEmail(cle, " Lea@Gmail.com", { pro: false })).toBe(
      pseudonymiserEmail(cle, "lea@gmail.com", { pro: false })
    );
    expect(pseudonymiserEmail(cle, "lea@gmail.com", { pro: false })).not.toBe(
      pseudonymiserEmail(cle, "leo@gmail.com", { pro: false })
    );
  });
});

describe("pseudonymiserTelephone", () => {
  it("donne un numéro des plages fictives, valide pour les schémas", () => {
    const fictifs = new Set(Array.from({ length: 200 }, (_, index) => pseudonymiserTelephone(cle, `06123456${index}`)));
    expect(new Set([...fictifs].map((fictif) => String(fictif).slice(0, 6)))).toEqual(new Set(PLAGES_TELEPHONE_FICTIF));
    for (const fictif of fictifs) {
      expect(fictif).toMatch(/^0\d{9}$/);
      expect(extensions.phone().safeParse(fictif).success).toBe(true);
      expect(telephoneNormalise(fictif as string)).toBe(`+33${String(fictif).slice(1)}`);
    }
  });

  it("donne le même numéro pour les écritures d'un même numéro", () => {
    expect(pseudonymiserTelephone(cle, "+33612345678")).toBe(pseudonymiserTelephone(cle, "06.12.34.56.78"));
    expect(pseudonymiserTelephone(cle, null)).toBeNull();
    expect(pseudonymiserTelephone(cle, "")).toBe("");
  });
});

describe("autres règles", () => {
  it("donne un INE au format accepté", () => {
    const fictif = pseudonymiserIne(cle, "123456789AB");
    expect(fictif).toMatch(INE_REGEX);
    expect(fictif).not.toBe("123456789AB");
    expect(pseudonymiserIne(cle, "123456789ab")).toBe(fictif);
    expect(pseudonymiserIne(cle, null)).toBeNull();
  });

  it("remplace les textes libres et les jetons", () => {
    expect(texteFixe("Appelé le 12/03, sa mère dit qu'il est malade")).toBe(TEXTE_ANONYMISE);
    expect(texteFixe(null)).toBeNull();
    expect(texteFixe("")).toBe("");
    expect(nouveauJeton(cle, "abc")).toMatch(/^[0-9a-f]{64}$/);
    expect(nouveauJeton(cle, "abc")).not.toBe(nouveauJeton(cle, "abd"));
  });

  it("rend un mot de passe inutilisable mais au bon format", () => {
    const hash = hashInutilisable();
    expect(compare("", hash)).toBe(false);
    expect(compare("password", hash)).toBe(false);
    expect(isTooWeak(hash)).toBe(false);
  });
});
