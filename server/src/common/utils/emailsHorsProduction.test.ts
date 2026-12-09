import { describe, expect, it } from "vitest";

import { estAutoriseeHorsProduction } from "./emailsHorsProduction";

describe("estAutoriseeHorsProduction", () => {
  it.each(["jeanne.dupont@beta.gouv.fr", "jeanne@apprentissage.beta.gouv.fr", " Jeanne@Beta.Gouv.FR "])(
    "accepte %s",
    (email) => {
      expect(estAutoriseeHorsProduction(email)).toBe(true);
    }
  );

  it.each(["jeanne@cfa-exemple.fr", "jeanne@faux-beta.gouv.fr", "jeanne@beta.gouv.fr.exemple.com", "sans-arobase"])(
    "refuse %s",
    (email) => {
      expect(estAutoriseeHorsProduction(email)).toBe(false);
    }
  );
});
