import type { Regles, Transformation } from "../arbre";
import { hashInutilisable } from "../contacts";
import { personne, type Outils, type Personne } from "../contexte";

import { emailPro, emailProDuParent, jeton, nom, telephone, texteFrequent, texteLibre, tirage } from "./fabriques";

type Objet = Record<string, unknown>;

export const USAGE_CIVILITE = "usersMigration.civility";
export const USAGE_FONCTION = "fonction";

const motDePasse: Transformation = (valeur) =>
  valeur === null || valeur === undefined || valeur === "" ? valeur : hashInutilisable();

export const reglesUsersMigration: Regles = {
  _id: "garder",
  email: emailProDuParent,
  password: motDePasse,
  civility: tirage(USAGE_CIVILITE),
  nom,
  prenom: nom,
  telephone,
  fonction: texteFrequent(USAGE_FONCTION),
  organisation_id: "garder",
  organisation_role: "garder",
  account_status: "garder",
  has_accept_cgu_version: "garder",
  created_at: "garder",
  confirmed_at: "garder",
  last_activation_email_sent_at: "garder",
  last_connection: "garder",
  onboarding_collaborateur_at: "garder",
  connection_history: "garder",
  password_updated_at: "garder",
  "emails[].token": jeton,
  "emails[].templateName": "garder",
  "emails[].payload": "vider",
  "emails[].sendDates": "garder",
  "emails[].openDate": "garder",
  "emails[].messageIds[]": jeton,
  "emails[].error[].type": "garder",
  "emails[].error[].message": texteLibre,
  unsubscribe: "garder",
};

const reglesInvitation: Regles = {
  _id: "garder",
  email: emailProDuParent,
  organisation_id: "garder",
  author_id: "garder",
  role: "garder",
  prenom: nom,
  nom,
  created_at: "garder",
  expires_at: "garder",
  demande_id: "garder",
  relance_admin_at: "garder",
};

export const reglesInvitations: Regles = { ...reglesInvitation, token: jeton };
export const reglesInvitationsArchive: Regles = reglesInvitation;

export const reglesConnexionInvitations: Regles = {
  _id: "garder",
  token: jeton,
  email: emailPro(),
  source: "garder",
  created_at: "garder",
  updated_at: "garder",
};

export const reglesDemandesActivationCfa: Regles = {
  _id: "garder",
  source: "garder",
  horodatage_brut: "garder",
  horodatage: "garder",
  email_saisi: emailPro(),
  email_corrige: emailPro(),
  email: emailPro(),
  fonction: texteFrequent(USAGE_FONCTION),
  siret_saisi_brut: "garder",
  siret_saisi: "garder",
  commentaire: texteLibre,
  siret_corrige: "garder",
  siret: "garder",
  uai: "garder",
  siret_propose: "garder",
  organisme_id: "garder",
  organisation_id: "garder",
  user_id: "garder",
  effectifs_erp: "garder",
  effectifs_deca: "garder",
  motifs: "garder",
  domaine_inconnu: "garder",
  branche: "garder",
  branche_initiale: "garder",
  branche_envoyee: "garder",
  a_envoyer: "garder",
  statut: "garder",
  motif_echec: texteLibre,
  envoye_par_id: "garder",
  envoye_par_email: emailPro(),
  envoi_en_cours_at: "garder",
  envoyee_at: "garder",
  invitation_id: "garder",
  invitez_queued_at: "garder",
  invitez_sent_at: "garder",
  relance_sans_compte_at: "garder",
  relance_validation_email_at: "garder",
  relance_avec_compte_at: "garder",
  relance_sans_invitation_at: "garder",
  etapes: "garder",
  created_at: "garder",
  updated_at: "garder",
};

export const reglesMissionLocaleCfaInvitations: Regles = {
  _id: "garder",
  mission_locale_id: "garder",
  author_id: "garder",
  organisme_id: "garder",
  organisation_id: "garder",
  siret: "garder",
  uai: "garder",
  "destinataires[].user_id": "garder",
  "destinataires[].email": emailPro(),
  note: texteLibre,
  cc_email: emailPro(),
  created_at: "garder",
};

export const reglesBrevoSyncSettings: Regles = {
  _id: "garder",
  key: "garder",
  daily_full_sync_enabled: "garder",
  instant_sync_enabled: "garder",
  events_enabled: "garder",
  ml_generic_contacts_enabled: "garder",
  updated_at: "garder",
  updated_by: emailPro(),
};

function texte(valeur: unknown): string | null {
  return typeof valeur === "string" ? valeur : null;
}

export function personneDuCompte(document: unknown): Personne {
  const compte = (typeof document === "object" && document !== null ? document : {}) as Objet;
  return personne(texte(compte.nom), texte(compte.prenom), null);
}

export function observerCompte(document: unknown, { distributions }: Outils): void {
  const compte = (typeof document === "object" && document !== null ? document : {}) as Objet;
  distributions.compter(USAGE_CIVILITE, compte.civility);
  if (typeof compte.fonction === "string") {
    distributions.compter(USAGE_FONCTION, compte.fonction);
  }
}
