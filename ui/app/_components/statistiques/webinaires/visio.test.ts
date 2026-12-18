import { describe, expect, it } from "vitest";

import { etatDepuisReponse, messageEchecVisio, VISIO_EN_COURS, VISIO_INACTIF } from "./visio";

describe("etatDepuisReponse", () => {
  it("garde la salle créée pour la rattacher au webinaire", () => {
    expect(etatDepuisReponse({ lien: "https://visio.numerique.gouv.fr/abc", room_id: "r1", raison: null })).toEqual({
      statut: "pret",
      roomId: "r1",
      lienGenere: "https://visio.numerique.gouv.fr/abc",
    });
  });

  it("distingue Visio non branché, adresse refusée et panne", () => {
    expect(etatDepuisReponse({ lien: null, room_id: null, raison: "non_configure" }).statut).toBe("non_configure");
    expect(etatDepuisReponse({ lien: null, room_id: null, raison: "domaine_non_autorise" }).statut).toBe("refuse");
    expect(etatDepuisReponse({ lien: null, room_id: null, raison: "utilisateur_inconnu" }).statut).toBe("refuse");
    expect(etatDepuisReponse({ lien: null, room_id: null, raison: "indisponible" }).statut).toBe("indisponible");
  });
});

describe("messageEchecVisio", () => {
  it("n'explique rien tant que Visio n'est pas branché, en cours ou réussi", () => {
    expect(messageEchecVisio(VISIO_INACTIF)).toBeNull();
    expect(messageEchecVisio(VISIO_EN_COURS)).toBeNull();
    expect(messageEchecVisio(etatDepuisReponse({ lien: null, room_id: null, raison: "non_configure" }))).toBeNull();
    expect(messageEchecVisio(etatDepuisReponse({ lien: "https://v.fr/a", room_id: "r", raison: null }))).toBeNull();
  });

  it("explique l'échec et invite à saisir son propre lien", () => {
    expect(messageEchecVisio({ statut: "refuse", roomId: null, lienGenere: null })).toMatch(/votre adresse/);
    expect(messageEchecVisio({ statut: "indisponible", roomId: null, lienGenere: null })).toMatch(/réessayer/);
  });
});
