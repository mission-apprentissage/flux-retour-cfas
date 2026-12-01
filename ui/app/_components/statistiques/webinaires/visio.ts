import type { IWebinaireVisio } from "shared/models/data/nationalStats.model";

/**
 * Salle Visio du webinaire : demandée une seule fois par tunnel, à l'arrivée sur l'étape des infos. Un échec ne
 * bloque rien, l'organisateur saisit alors son propre lien.
 */
export interface EtatVisio {
  statut: "inactif" | "en_cours" | "pret" | "non_configure" | "refuse" | "indisponible";
  /** Salle créée, à rattacher au webinaire tant que le lien n'a pas été remplacé. */
  roomId: string | null;
  lienGenere: string | null;
}

export const VISIO_INACTIF: EtatVisio = { statut: "inactif", roomId: null, lienGenere: null };

export const VISIO_EN_COURS: EtatVisio = { statut: "en_cours", roomId: null, lienGenere: null };

export function etatDepuisReponse({ lien, room_id, raison }: IWebinaireVisio): EtatVisio {
  if (lien) return { statut: "pret", roomId: room_id, lienGenere: lien };
  if (raison === "non_configure") return { statut: "non_configure", roomId: null, lienGenere: null };
  if (raison === "domaine_non_autorise" || raison === "utilisateur_inconnu") {
    return { statut: "refuse", roomId: null, lienGenere: null };
  }
  return { statut: "indisponible", roomId: null, lienGenere: null };
}

/** Explication à l'organisateur quand le lien n'a pas pu être créé ; rien tant que Visio n'est pas branché. */
export function messageEchecVisio({ statut }: EtatVisio): string | null {
  if (statut === "refuse") {
    return "Visio n'a pas pu créer de salle avec votre adresse. Saisissez le lien de votre outil de visioconférence.";
  }
  if (statut === "indisponible") {
    return "Le lien Visio n'a pas pu être créé pour le moment. Vous pouvez réessayer ou saisir le lien de votre outil de visioconférence.";
  }
  return null;
}
