import { describe, expect, it } from "vitest";

import { calculerAge } from "./age";

describe("calculerAge()", () => {
  const maintenant = new Date(2026, 5, 15);

  it("compte l'année en cours une fois l'anniversaire passé", () => {
    expect(calculerAge(new Date(2006, 5, 15), maintenant)).toBe(20);
    expect(calculerAge(new Date(2006, 0, 1), maintenant)).toBe(20);
  });

  it("retire un an tant que l'anniversaire n'est pas passé", () => {
    expect(calculerAge(new Date(2006, 5, 16), maintenant)).toBe(19);
    expect(calculerAge(new Date(2006, 11, 31), maintenant)).toBe(19);
  });

  it("accepte une date au format texte", () => {
    expect(calculerAge("2006-01-01T12:00:00", maintenant)).toBe(20);
  });
});
