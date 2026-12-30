import type { Regles } from "../arbre";
import { personne, type Personne } from "../contexte";

import { emailJeune, ine, lieuTire, nom, rueFictive, telephone } from "./fabriques";

type Objet = Record<string, unknown>;

const codePostalDuVoeu = (raw: Objet) => raw.code_postal;

export const reglesVoeuxAffelnet: Regles = {
  _id: "garder",
  organisme_formateur_id: "garder",
  organisme_responsable_id: "garder",
  effectif_id: "garder",
  effectif_deca_id: "garder",
  created_at: "garder",
  updated_at: "garder",
  deleted_at: "garder",
  is_contacted: "garder",
  formation_catalogue_id: "garder",
  academie_code: "garder",
  annee_scolaire_rentree: "garder",
  _computed: "garder",

  "raw.academie": "garder",
  "raw.ine": ine,
  "raw.nom": nom,
  "raw.prenom_1": nom,
  "raw.prenom_2": nom,
  "raw.prenom_3": nom,
  "raw.adresse_1": rueFictive,
  "raw.adresse_2": "vider",
  "raw.adresse_3": "vider",
  "raw.adresse_4": "vider",
  "raw.code_postal": lieuTire("code_postal", codePostalDuVoeu),
  "raw.ville": lieuTire("commune", codePostalDuVoeu),
  "raw.pays": "garder",
  "raw.telephone_responsable_1": telephone,
  "raw.telephone_responsable_2": telephone,
  "raw.mail_responsable_1": emailJeune,
  "raw.mail_responsable_2": emailJeune,
  "raw.type_etab_origine": "garder",
  "raw.libelle_etab_origine": "garder",
  "raw.ville_etab_origine": "garder",
  "raw.type_etab_accueil": "garder",
  "raw.libelle_etab_accueil": "garder",
  "raw.cle_ministere_educatif": "garder",
  "raw.uai_cio_etab_accueil": "garder",
  "raw.uai_etatblissement_formateur": "garder",
  "raw.uai_etablissement_responsable": "garder",
  "raw.libelle_public_etablissement": "garder",
  "raw.annee_scolaire_rentree": "garder",
};

export function personneDuVoeu(document: unknown): Personne {
  const voeu = (typeof document === "object" && document !== null ? document : {}) as Objet;
  const raw = (typeof voeu.raw === "object" && voeu.raw !== null ? voeu.raw : {}) as Objet;
  return personne(
    typeof raw.nom === "string" ? raw.nom : null,
    typeof raw.prenom_1 === "string" ? raw.prenom_1 : null,
    null
  );
}
