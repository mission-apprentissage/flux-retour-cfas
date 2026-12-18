import { CFA_DEPLOIEMENT_REFERENCE_DATE } from "shared/constants/collaboration";
import { describe, expect, it } from "vitest";

import {
  avaitCollabore,
  avaitCompteTba,
  classifyCfa,
  type ICfaSegmentationFacts,
} from "@/common/actions/cfa/cfa-segmentation.actions";

const NOW = new Date("2026-12-01T10:00:00.000Z");
const joursAvant = (jours: number) => new Date(NOW.getTime() - jours * 24 * 60 * 60 * 1000);

const faits = (overrides: Partial<ICfaSegmentationFacts> = {}): ICfaSegmentationFacts => ({
  eligible: true,
  contactAdmin: true,
  compteConfirme: false,
  derniereConnexion: null,
  derniereActiviteOrganisation: null,
  premiereActiviteDepuisReference: null,
  nbCollaborations: 0,
  premiereCollaboration: null,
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

describe("modèles de webinaire", () => {
  const modelesDe = (overrides: Partial<ICfaSegmentationFacts>) =>
    Object.entries(classifyCfa(faits(overrides), NOW).modeles)
      .filter(([, appartient]) => appartient)
      .map(([modele]) => modele);

  it("range un CFA éligible, jamais connecté ni collaboré, dans « inviter de nouveaux CFA » et « sans modèle »", () => {
    expect(modelesDe({})).toEqual(["inviter_nouveaux_cfa", "sans_modele"]);
  });

  it("range un CFA connecté qui n'a jamais collaboré dans « mobiliser pour la première collaboration »", () => {
    expect(modelesDe({ derniereConnexion: joursAvant(10) })).toEqual([
      "mobiliser_premiere_collaboration",
      "sans_modele",
    ]);
  });

  it("range un CFA dont la dernière collaboration a plus de 30 jours dans « relancer des CFA peu actifs »", () => {
    expect(modelesDe({ nbCollaborations: 2, derniereCollaboration: joursAvant(45) })).toEqual([
      "relancer_cfa_peu_actifs",
      "sans_modele",
    ]);
  });

  it("ne relance pas un CFA qui a collaboré dans les 30 derniers jours", () => {
    expect(modelesDe({ nbCollaborations: 2, derniereCollaboration: joursAvant(10) })).toEqual(["sans_modele"]);
  });

  it("n'attend pas le contact admin pour ranger un CFA connecté dans « mobiliser », mais l'exclut de « inviter »", () => {
    expect(modelesDe({ contactAdmin: false })).toEqual(["sans_modele"]);
    expect(modelesDe({ contactAdmin: false, derniereConnexion: joursAvant(10) })).toEqual([
      "mobiliser_premiere_collaboration",
      "sans_modele",
    ]);
  });

  it("ne range aucun CFA non éligible dans un modèle", () => {
    expect(modelesDe({ eligible: false, nbCollaborations: 2, derniereCollaboration: joursAvant(90) })).toEqual([]);
  });
});

describe("avaitCompteTba et avaitCollabore", () => {
  const JOURS_30 = joursAvant(30);

  it("n'avait pas de compte TBA sans connexion depuis le 20/09 ni collaboration", () => {
    expect(avaitCompteTba(faits(), JOURS_30)).toBe(false);
    expect(avaitCollabore(faits(), JOURS_30)).toBe(false);
  });

  it("avait un compte TBA si une activité depuis le 20/09 est antérieure à la date", () => {
    expect(avaitCompteTba(faits({ premiereActiviteDepuisReference: joursAvant(40) }), JOURS_30)).toBe(true);
  });

  it("n'avait pas encore de compte TBA si la première activité date d'après", () => {
    expect(avaitCompteTba(faits({ premiereActiviteDepuisReference: joursAvant(10) }), JOURS_30)).toBe(false);
  });

  it("avait un compte TBA dès sa première collaboration, même sans connexion connue", () => {
    const fait = faits({ nbCollaborations: 1, premiereCollaboration: joursAvant(35) });
    expect(avaitCollabore(fait, JOURS_30)).toBe(true);
    expect(avaitCompteTba(fait, JOURS_30)).toBe(true);
  });

  it("n'avait pas collaboré si le premier dossier a été envoyé depuis", () => {
    const fait = faits({ nbCollaborations: 2, premiereCollaboration: joursAvant(5) });
    expect(avaitCollabore(fait, JOURS_30)).toBe(false);
    expect(avaitCompteTba(fait, JOURS_30)).toBe(false);
  });
});
