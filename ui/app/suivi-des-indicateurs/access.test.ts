import { describe, expect, it } from "vitest";

import type { AuthContext } from "@/common/internal/AuthContext";

import { peutOrganiserWebinaire } from "./access";

const utilisateur = (type?: string) => ({ organisation: type ? { type } : undefined }) as unknown as AuthContext;

describe("peutOrganiserWebinaire", () => {
  it.each(["ADMINISTRATEUR", "DREETS", "DDETS"])("autorise %s", (type) => {
    expect(peutOrganiserWebinaire(utilisateur(type))).toBe(true);
  });

  it.each(["ARML", "MISSION_LOCALE", "ORGANISME_FORMATION"])("refuse %s", (type) => {
    expect(peutOrganiserWebinaire(utilisateur(type))).toBe(false);
  });

  it("refuse un visiteur non connecté ou sans organisation", () => {
    expect(peutOrganiserWebinaire(null)).toBe(false);
    expect(peutOrganiserWebinaire(utilisateur())).toBe(false);
  });
});
