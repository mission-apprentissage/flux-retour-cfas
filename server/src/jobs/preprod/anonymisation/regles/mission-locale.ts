import { prefixer, type Regles } from "../arbre";
import { personne, type Outils, type Personne } from "../contexte";

import { personneDeLEffectif, reglesEffectif } from "./effectif";
import {
  emailJeune,
  identifiantNormalise,
  jeton,
  lieuTire,
  nom,
  rueFictive,
  telephone,
  telephoneNormaliseFictif,
  texteLibre,
  tirage,
} from "./fabriques";

type Objet = Record<string, unknown>;

export const USAGE_RQTH_DECLAREE = "organisme_data.verified_info.rqth_declare";

function objet(valeur: unknown): Objet {
  return typeof valeur === "object" && valeur !== null && !Array.isArray(valeur) ? (valeur as Objet) : {};
}

const codePostalVerifie = (parent: Objet) => parent.adresse_code_postal;

export const reglesMissionLocaleEffectif: Regles = {
  _id: "garder",
  mission_locale_id: "garder",
  effectif_id: "garder",
  date_rupture: "garder",
  identifiant_normalise: identifiantNormalise,
  situation: "garder",
  situation_autre: texteLibre,
  created_at: "garder",
  updated_at: "garder",
  deja_connu: "garder",
  connaissance_ml: "garder",
  commentaires: texteLibre,
  probleme_type: "garder",
  probleme_detail: texteLibre,
  ...prefixer(reglesEffectif, "effectif_snapshot"),
  effectif_snapshot_date: "garder",
  email_status: "garder",

  organisme_data: "garder",
  "organisme_data.commentaires": texteLibre,
  "organisme_data.commentaires_par_motif.*": texteLibre,
  "organisme_data.cause_rupture": texteLibre,
  "organisme_data.referent_coordonnees": texteLibre,
  "organisme_data.note_complementaire": texteLibre,
  "organisme_data.verified_info.telephone": telephone,
  "organisme_data.verified_info.courriel": emailJeune,
  "organisme_data.verified_info.adresse_rue": rueFictive,
  "organisme_data.verified_info.adresse_code_postal": lieuTire("code_postal", codePostalVerifie),
  "organisme_data.verified_info.adresse_commune": lieuTire("commune", codePostalVerifie),
  "organisme_data.verified_info.rqth_declare": tirage(USAGE_RQTH_DECLAREE),
  "organisme_data.verified_info.responsable_legal.nom": nom,
  "organisme_data.verified_info.responsable_legal.telephone": telephone,
  "organisme_data.verified_info.responsable_legal.courriel": emailJeune,
  "organisme_data.form_feedback.remarque": texteLibre,

  effectif_choice: "garder",
  "effectif_choice.telephone": telephone,

  brevo: "garder",
  "brevo.token": jeton,
  "brevo.history[].token": jeton,

  whatsapp_contact: "garder",
  "whatsapp_contact.phone_normalized": telephoneNormaliseFictif,
  "whatsapp_contact.message_id": jeton,
  "whatsapp_contact.brevo_visitor_id": jeton,
  "whatsapp_contact.user_response_raw": texteLibre,
  "whatsapp_contact.messages_history[].content": texteLibre,
  "whatsapp_contact.messages_history[].brevo_message_id": jeton,
  "whatsapp_contact.rdv_redirect_token": jeton,

  soft_deleted: "garder",
  a_traiter: "garder",
  injoignable: "garder",
  nouveau_contrat: "garder",
  date_traitement: "garder",
  date_dernier_passage_a_recontacter: "garder",
  date_derniere_action_ml: "garder",
  current_status: "garder",
  computed: "garder",
  whatsapp_callback_requested: "garder",
  whatsapp_callback_requested_at: "garder",
  whatsapp_no_help_responded: "garder",
  whatsapp_no_help_responded_at: "garder",
  souhaite_rdv: "garder",
  souhaite_rdv_at: "garder",
  souhaite_rdv_source: "garder",
  classification_reponse_appel: "garder",
  deca_feedback: "garder",
  cfa_rupture_declaration: "garder",
};

export const reglesMissionLocaleEffectifLog: Regles = {
  _id: "garder",
  mission_locale_effectif_id: "garder",
  situation: "garder",
  situation_autre: texteLibre,
  deja_connu: "garder",
  connaissance_ml: "garder",
  commentaires: texteLibre,
  probleme_type: "garder",
  probleme_detail: texteLibre,
  event: "garder",
  created_at: "garder",
  created_by: "garder",
  read_by: "garder",
};

export const reglesFranceTravailEffectif: Regles = {
  _id: "garder",
  soft_deleted: "garder",
  created_at: "garder",
  updated_at: "garder",
  effectif_id: "garder",
  identifiant_normalise: identifiantNormalise,
  ...prefixer(reglesEffectif, "effectif_snapshot"),
  effectif_snapshot_date: "garder",
  code_region: "garder",
  date_inscription: "garder",
  romes: "garder",
  current_status: "garder",
  ft_data: "garder",
  "ft_data.*.commentaire": texteLibre,
};

export function personneDuSuivi(document: unknown): Personne {
  const suivi = objet(document);
  const snapshot = objet(suivi.effectif_snapshot);
  const missionLocaleId = typeof suivi.mission_locale_id === "number" ? suivi.mission_locale_id : null;
  if (Object.keys(objet(snapshot.apprenant)).length > 0) {
    const depuisSnapshot = personneDeLEffectif(snapshot);
    return { ...depuisSnapshot, missionLocaleId: missionLocaleId ?? depuisSnapshot.missionLocaleId };
  }
  const identifiant = objet(suivi.identifiant_normalise);
  return personne(
    typeof identifiant.nom === "string" ? identifiant.nom : null,
    typeof identifiant.prenom === "string" ? identifiant.prenom : null,
    identifiant.date_de_naissance instanceof Date ? identifiant.date_de_naissance : null,
    missionLocaleId
  );
}

export function observerSuiviMissionLocale(document: unknown, { distributions }: Outils): void {
  const verifie = objet(objet(objet(document).organisme_data).verified_info);
  distributions.compter(USAGE_RQTH_DECLAREE, verifie.rqth_declare);
}
