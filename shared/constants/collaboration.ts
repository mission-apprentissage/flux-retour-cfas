import { SITUATION_ENUM } from "../models/data/missionLocaleEffectif.model";

/**
 * Date à partir de laquelle on commence à compter les événements de
 * collaboration CFA / Mission Locale (V2 TBA).
 */
export const COLLABORATION_CUTOFF_DATE = new Date("2026-01-01T00:00:00.000Z");

/**
 * Situations considérées comme une réponse du jeune (utilisé pour le KPI
 * "jeunes_repondus" et le détail d'export "reponse_jeune").
 */
export const REPONDU_SITUATIONS: ReadonlyArray<SITUATION_ENUM> = [
  SITUATION_ENUM.RDV_PRIS,
  SITUATION_ENUM.NOUVEAU_PROJET,
  SITUATION_ENUM.NE_VEUT_PAS_ACCOMPAGNEMENT,
  SITUATION_ENUM.NE_SOUHAITE_PAS_ETRE_RECONTACTE,
  SITUATION_ENUM.CHERCHE_CONTRAT,
  SITUATION_ENUM.REORIENTATION,
  SITUATION_ENUM.AUTRE,
];

/**
 * Délai, en jours, après lequel un dossier en rupture est transmis automatiquement
 * à la Mission Locale pour un CFA en collaboration — et à partir duquel la ML peut
 * le traiter. Visibilité et capacité de traitement partagent ce seuil.
 */
export const CFA_COLLAB_AUTO_SEND_DELAI_DAYS = 45;

/**
 * Jours sans connexion d'un membre du CFA (ou depuis son activation ML) après lesquels
 * la relance d'inactivité est envoyée à un CFA en collaboration.
 */
export const CFA_COLLAB_INACTIVITE_RELANCE_DAYS = 30;

/**
 * Jours après la relance d'inactivité, sans reconnexion, après lesquels le délai de
 * collaboration du CFA est suspendu : ses ruptures remontent immédiatement à la Mission Locale.
 */
export const CFA_COLLAB_INACTIVITE_SUSPENSION_DAYS = 5;

/** Suivi du déploiement des CFA : un CFA est « connecté » s'il a utilisé le TBA depuis cette date (20/09/2026, minuit à Paris). */
export const CFA_DEPLOIEMENT_REFERENCE_DATE = new Date("2026-09-19T22:00:00.000Z");

/** Jours après lesquels un CFA invité sans avoir collaboré, ou sa dernière collaboration, justifient une relance. */
export const CFA_RELANCE_DELAI_DAYS = 30;

/** Fenêtre, en jours, sur laquelle le funnel d'adoption des CFA affiche sa variation absolue. */
export const CFA_ADOPTION_VARIATION_DAYS = 30;
