import { describe, expect, it } from "vitest";

import { Cle } from "./cle";
import { Distributions } from "./tirages";

const cle = new Cle("secret-de-test-assez-long-pour-la-cle-hmac");

const observees = () => {
  const distributions = new Distributions();
  for (let index = 0; index < 1000; index++) {
    distributions.compter("rqth", index < 20);
    distributions.compter("sexe", index % 2 ? "M" : "F");
  }
  distributions.compter("rqth", null);
  return distributions;
};

describe("Distributions", () => {
  it("tire sans regarder la valeur réelle", () => {
    const distributions = observees();
    for (let index = 0; index < 200; index++) {
      expect(distributions.tirer(cle, "sexe", "M", `id${index}`)).toBe(
        distributions.tirer(cle, "sexe", "F", `id${index}`)
      );
    }
  });

  it("garde null et undefined", () => {
    const distributions = observees();
    expect(distributions.tirer(cle, "rqth", null, "id")).toBeNull();
    expect(distributions.tirer(cle, "rqth", undefined, "id")).toBeUndefined();
  });

  it("suit le taux observé", () => {
    const distributions = observees();
    let vrais = 0;
    for (let index = 0; index < 20_000; index++) {
      vrais += distributions.tirer(cle, "rqth", false, `id${index}`) ? 1 : 0;
    }
    expect(vrais / 20_000).toBeGreaterThan(0.015);
    expect(vrais / 20_000).toBeLessThan(0.025);
  });

  it("refuse un tirage sans observation", () => {
    expect(() => new Distributions().tirer(cle, "sexe", "M", "id")).toThrow("Aucune valeur observée");
  });
});
