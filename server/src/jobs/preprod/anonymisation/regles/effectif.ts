import { zApprenant } from "shared/models/data/effectifs/apprenant.part";

import { adresseTypee } from "../adresses";
import type { Regles } from "../arbre";
import { personne, type Outils, type Personne } from "../contexte";

import {
  adresseDeNaissance,
  adresseEmployeur,
  adresseJeune,
  codePostalDeNaissance,
  dateDeNaissance,
  denominationEmployeur,
  emailJeune,
  emailProDuParent,
  idErpApprenant,
  ine,
  messageDErreur,
  nom,
  telephone,
  texteFrequent,
  texteLibre,
  tirage,
} from "./fabriques";

type Objet = Record<string, unknown>;

export const USAGES_TIRES = {
  sexe: "apprenant.sexe",
  nationalite: "apprenant.nationalite",
  rqth: "apprenant.rqth",
  sportif: "apprenant.inscription_sportif_haut_niveau",
  pcs: "apprenant.representant_legal.pcs",
} as const;

type UsageTire = (typeof USAGES_TIRES)[keyof typeof USAGES_TIRES];

const SCHEMAS_TIRES: Record<UsageTire, { safeParse: (valeur: unknown) => { success: boolean } }> = {
  [USAGES_TIRES.sexe]: zApprenant.shape.sexe,
  [USAGES_TIRES.nationalite]: zApprenant.shape.nationalite,
  [USAGES_TIRES.rqth]: zApprenant.shape.rqth,
  [USAGES_TIRES.sportif]: zApprenant.shape.inscription_sportif_haut_niveau,
  [USAGES_TIRES.pcs]: zApprenant.shape.representant_legal.unwrap().unwrap().shape.pcs,
};

export const USAGE_CAUSE_RUPTURE = "cause-rupture";
export const USAGE_CAUSE_EXCLUSION = "cause-exclusion";

function objet(valeur: unknown): Objet {
  return typeof valeur === "object" && valeur !== null && !Array.isArray(valeur) ? (valeur as Objet) : {};
}

function texte(valeur: unknown): string | undefined {
  return typeof valeur === "string" ? valeur : undefined;
}

export const reglesEffectif: Regles = {
  _id: "garder",
  organisme_id: "garder",
  organisme_responsable_id: "garder",
  organisme_formateur_id: "garder",
  id_erp_apprenant: idErpApprenant((effectif) => ({ source: effectif.source, ine: objet(effectif.apprenant).ine })),
  source: "garder",
  source_organisme_id: "garder",
  annee_scolaire: "garder",
  updated_at: "garder",
  created_at: "garder",
  transmitted_at: "garder",
  archive: "garder",
  deca_raw_id: "garder",
  etablissement_formation_siret: "garder",
  fleche: "garder",
  is_deca_compatible: "garder",
  lieu_de_formation: "garder",
  _computed: "garder",

  "apprenant.ine": ine,
  "apprenant.nom": nom,
  "apprenant.prenom": nom,
  "apprenant.sexe": tirage(USAGES_TIRES.sexe),
  "apprenant.date_de_naissance": dateDeNaissance,
  "apprenant.code_postal_de_naissance": codePostalDeNaissance,
  "apprenant.nationalite": tirage(USAGES_TIRES.nationalite),
  "apprenant.regime_scolaire": "garder",
  "apprenant.rqth": tirage(USAGES_TIRES.rqth),
  "apprenant.date_rqth": "vider",
  "apprenant.affelnet": "garder",
  "apprenant.parcoursup": "garder",
  "apprenant.inscription_sportif_haut_niveau": tirage(USAGES_TIRES.sportif),
  "apprenant.courriel": emailJeune,
  "apprenant.telephone": telephone,
  "apprenant.adresse": adresseJeune,
  "apprenant.adresse_naissance": adresseDeNaissance,
  "apprenant.historique_statut": "garder",
  "apprenant.situation_avant_contrat": "garder",
  "apprenant.derniere_situation": "garder",
  "apprenant.dernier_organisme_uai": "garder",
  "apprenant.type_cfa": "garder",
  "apprenant.dernier_diplome": "garder",
  "apprenant.mineur": "vider",
  "apprenant.mineur_emancipe": "garder",
  "apprenant.representant_legal.nom": nom,
  "apprenant.representant_legal.prenom": nom,
  "apprenant.representant_legal.meme_adresse": "garder",
  "apprenant.representant_legal.adresse": adresseJeune,
  "apprenant.representant_legal.courriel": emailJeune,
  "apprenant.representant_legal.telephone": telephone,
  "apprenant.representant_legal.pcs": tirage(USAGES_TIRES.pcs),
  "apprenant.has_nir": "garder",
  "apprenant.responsable_mail1": emailJeune,
  "apprenant.responsable_mail2": emailJeune,
  "apprenant.organisme_gestionnaire": "garder",
  "apprenant.custom_statut_apprenant": texteLibre,

  formation: "garder",
  "formation.cause_exclusion": texteFrequent(USAGE_CAUSE_EXCLUSION),
  "formation.referent_handicap.nom": nom,
  "formation.referent_handicap.prenom": nom,
  "formation.referent_handicap.email": emailProDuParent,

  "contrats[].siret": "garder",
  "contrats[].denomination": denominationEmployeur,
  "contrats[].type_employeur": "garder",
  "contrats[].naf": "garder",
  "contrats[].nombre_de_salaries": "garder",
  "contrats[].adresse": adresseEmployeur,
  "contrats[].date_debut": "garder",
  "contrats[].date_fin": "garder",
  "contrats[].date_rupture": "garder",
  "contrats[].cause_rupture": texteFrequent(USAGE_CAUSE_RUPTURE),

  "validation_errors[].fieldName": "garder",
  "validation_errors[].type": "garder",
  "validation_errors[].inputValue": "vider",
  "validation_errors[].message": messageDErreur,
};

export function personneDeLEffectif(effectif: unknown): Personne {
  const apprenant = objet(objet(effectif).apprenant);
  const dateNaissance = apprenant.date_de_naissance instanceof Date ? apprenant.date_de_naissance : null;
  const missionLocaleId = objet(apprenant.adresse).mission_locale_id;
  return personne(
    texte(apprenant.nom),
    texte(apprenant.prenom),
    dateNaissance,
    typeof missionLocaleId === "number" ? missionLocaleId : null
  );
}

export function observerEffectif(effectif: unknown, { communes, distributions }: Outils): void {
  const apprenant = objet(objet(effectif).apprenant);
  const observerTirage = (usage: UsageTire, valeur: unknown) => {
    if (SCHEMAS_TIRES[usage].safeParse(valeur).success) {
      distributions.compter(usage, valeur);
    }
  };
  observerTirage(USAGES_TIRES.sexe, apprenant.sexe);
  observerTirage(USAGES_TIRES.nationalite, apprenant.nationalite);
  observerTirage(USAGES_TIRES.rqth, apprenant.rqth);
  observerTirage(USAGES_TIRES.sportif, apprenant.inscription_sportif_haut_niveau);
  observerTirage(USAGES_TIRES.pcs, objet(apprenant.representant_legal).pcs);
  communes.observer(adresseTypee(apprenant.adresse));
  for (const contrat of Array.isArray(objet(effectif).contrats) ? (objet(effectif).contrats as unknown[]) : []) {
    const cause = objet(contrat).cause_rupture;
    if (typeof cause === "string") {
      distributions.compter(USAGE_CAUSE_RUPTURE, cause);
    }
  }
  const exclusion = objet(objet(effectif).formation).cause_exclusion;
  if (typeof exclusion === "string") {
    distributions.compter(USAGE_CAUSE_EXCLUSION, exclusion);
  }
}

export const reglesEffectifArchive: Regles = {
  ...reglesEffectif,
  "suppression.user_id": "garder",
  "suppression.motif": "garder",
  "suppression.description": texteLibre,
  "suppression.date": "garder",
};
