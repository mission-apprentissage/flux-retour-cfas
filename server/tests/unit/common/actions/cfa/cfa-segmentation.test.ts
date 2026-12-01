import { CFA_DEPLOIEMENT_REFERENCE_DATE } from "shared/constants/collaboration";
import { describe, expect, it } from "vitest";

import { classifyCfa, type ICfaSegmentationFacts } from "@/common/actions/cfa/cfa-segmentation.actions";

const NOW = new Date("2026-12-01T10:00:00.000Z");
const joursAvant = (jours: number) => new Date(NOW.getTime() - jours * 24 * 60 * 60 * 1000);

const faits = (overrides: Partial<ICfaSegmentationFacts> = {}): ICfaSegmentationFacts => ({
  eligible: true,
  contactAdmin: true,
  compteConfirme: false,
  derniereConnexion: null,
  derniereActiviteOrganisation: null,
  nbCollaborations: 0,
  derniereCollaboration: null,
  derniereInvitation: null,
  ...overrides,
});

const listesDe = (overrides: Partial<ICfaSegmentationFacts>) => {
  const { listes } = classifyCfa(faits(overrides), NOW);
  return Object.entries(listes)
    .filter(([, appartient]) => appartient)
    .map(([liste]) => liste);
};

describe("classifyCfa", () => {
  describe("éligibilité à la collaboration", () => {
    it("est « non » pour un CFA non éligible, même avec un contact admin", () => {
      expect(classifyCfa(faits({ eligible: false }), NOW).eligibilite).toBe("non");
      expect(listesDe({ eligible: false, nbCollaborations: 3, derniereCollaboration: joursAvant(90) })).toEqual([]);
    });

    it("est « à compléter » pour un CFA éligible sans contact admin", () => {
      expect(classifyCfa(faits({ contactAdmin: false }), NOW).eligibilite).toBe("a_completer");
      expect(listesDe({ contactAdmin: false })).toEqual(["a_completer"]);
    });

    it("est « oui » pour un CFA éligible avec un contact admin", () => {
      expect(classifyCfa(faits(), NOW).eligibilite).toBe("oui");
    });
  });

  describe("connexion depuis le 20/09/2026", () => {
    it("compte comme connecté une connexion exactement à minuit heure de Paris le 20/09", () => {
      expect(classifyCfa(faits({ derniereConnexion: CFA_DEPLOIEMENT_REFERENCE_DATE }), NOW).connecte).toBe(true);
    });

    it("ne compte pas une connexion de la veille", () => {
      const veille = new Date(CFA_DEPLOIEMENT_REFERENCE_DATE.getTime() - 1);
      expect(classifyCfa(faits({ derniereConnexion: veille }), NOW).connecte).toBe(false);
    });

    it("compte aussi l'activité enregistrée sur l'organisation", () => {
      expect(classifyCfa(faits({ derniereActiviteOrganisation: joursAvant(2) }), NOW).connecte).toBe(true);
    });
  });

  describe("listes", () => {
    it("range dans « à acquérir » un CFA éligible avec contact, jamais connecté ni collaboré", () => {
      expect(listesDe({})).toEqual(["a_acquerir"]);
    });

    it("range dans « à mobiliser » un CFA connecté qui n'a jamais collaboré, et le sort de « à acquérir »", () => {
      expect(listesDe({ compteConfirme: true, derniereConnexion: joursAvant(5) })).toEqual(["a_mobiliser"]);
    });

    it("garde « à mobiliser » pour un CFA connecté sans contact admin, qui est aussi « à compléter »", () => {
      expect(listesDe({ contactAdmin: false, compteConfirme: true, derniereConnexion: joursAvant(5) })).toEqual([
        "a_mobiliser",
        "a_completer",
      ]);
    });

    it("sort de « à acquérir » et « à mobiliser » dès qu'une collaboration a été initiée", () => {
      expect(
        listesDe({ nbCollaborations: 1, derniereCollaboration: joursAvant(3), derniereConnexion: joursAvant(3) })
      ).toEqual([]);
    });
  });

  describe("à relancer", () => {
    it("retient un CFA invité depuis 30 jours sans compte", () => {
      expect(listesDe({ derniereInvitation: joursAvant(30) })).toEqual(["a_acquerir", "a_relancer"]);
    });

    it("ne retient pas une invitation de 29 jours", () => {
      expect(listesDe({ derniereInvitation: joursAvant(29) })).toEqual(["a_acquerir"]);
    });

    it("retient un CFA invité depuis plus de 30 jours qui a un compte mais n'a pas collaboré", () => {
      expect(
        listesDe({ derniereInvitation: joursAvant(45), compteConfirme: true, derniereConnexion: joursAvant(10) })
      ).toEqual(["a_mobiliser", "a_relancer"]);
    });

    it("ne retient pas un CFA invité qui a un compte et a collaboré récemment", () => {
      expect(
        listesDe({
          derniereInvitation: joursAvant(60),
          compteConfirme: true,
          nbCollaborations: 2,
          derniereCollaboration: joursAvant(10),
        })
      ).toEqual([]);
    });

    it("retient un CFA dont la dernière collaboration remonte à plus de 30 jours", () => {
      expect(listesDe({ nbCollaborations: 2, derniereCollaboration: joursAvant(31) })).toEqual(["a_relancer"]);
    });

    it("ne retient pas une dernière collaboration d'exactement 30 jours", () => {
      expect(listesDe({ nbCollaborations: 2, derniereCollaboration: joursAvant(30) })).toEqual([]);
    });

    it("ne retient jamais un CFA non éligible", () => {
      expect(listesDe({ eligible: false, derniereInvitation: joursAvant(90) })).toEqual([]);
    });
  });
});
