import type { Regles } from "../arbre";
import { texteFixe } from "../contacts";
import { personne, type Outils, type Personne } from "../contexte";
import { lireDateTexte } from "../identite";

import { USAGE_CAUSE_EXCLUSION, USAGE_CAUSE_RUPTURE, USAGES_TIRES } from "./effectif";
import {
  codePostalDeNaissance,
  dateDeNaissanceTexte,
  emailJeune,
  emailProDuParent,
  idErpApprenant,
  ine,
  lieuTire,
  messageDErreur,
  nom,
  rueFictive,
  scalaires,
  telephone,
  texteFrequent,
  tirage,
} from "./fabriques";

type Objet = Record<string, unknown>;

const CHAMPS_GARDES = [
  "_id",
  "uai_etablissement",
  "nom_etablissement",
  "id_formation",
  "annee_scolaire",
  "statut_apprenant",
  "date_metier_mise_a_jour_statut",
  "siret_etablissement",
  "libelle_court_formation",
  "libelle_long_formation",
  "annee_formation",
  "formation_rncp",
  "contrat_date_debut",
  "contrat_date_fin",
  "contrat_date_rupture",
  "contrat_date_debut_2",
  "contrat_date_fin_2",
  "contrat_date_rupture_2",
  "contrat_date_debut_3",
  "contrat_date_fin_3",
  "contrat_date_rupture_3",
  "contrat_date_debut_4",
  "contrat_date_fin_4",
  "contrat_date_rupture_4",
  "siret_employeur",
  "siret_employeur_2",
  "siret_employeur_3",
  "siret_employeur_4",
  "has_nir",
  "derniere_situation",
  "dernier_organisme_uai",
  "type_cfa",
  "obtention_diplome_formation",
  "date_obtention_diplome_formation",
  "date_exclusion_formation",
  "formation_presentielle",
  "etablissement_lieu_de_formation_adresse",
  "etablissement_lieu_de_formation_code_postal",
  "date_inscription_formation",
  "date_entree_formation",
  "date_fin_formation",
  "duree_theorique_formation",
  "duree_theorique_formation_mois",
  "etablissement_responsable_uai",
  "etablissement_responsable_siret",
  "etablissement_formateur_uai",
  "etablissement_formateur_siret",
  "etablissement_lieu_de_formation_uai",
  "etablissement_lieu_de_formation_siret",
  "formation_cfd",
  "source",
  "source_organisme_id",
  "user_erp_id",
  "effectif_id",
  "organisme_id",
  "updated_at",
  "created_at",
  "processed_at",
  "api_version",
  "computed_day",
  "upload_id",
  "has_error",
  "organisme_attribution",
  "validation_errors[].path",
] as const;

const codePostalApprenant = (parent: Objet) => parent.code_postal_apprenant;

export const reglesFileErp: Regles = {
  ...Object.fromEntries(CHAMPS_GARDES.map((chemin) => [chemin, "garder"])),
  periode_formation: scalaires,
  nom_apprenant: nom,
  prenom_apprenant: nom,
  date_de_naissance_apprenant: dateDeNaissanceTexte,
  id_erp_apprenant: idErpApprenant((file) => ({ source: file.source, ine: file.ine_apprenant })),
  ine_apprenant: ine,
  email_contact: emailJeune,
  tel_apprenant: (valeur, contexte, parent) =>
    typeof valeur === "number" ? telephone(String(valeur), contexte, parent) : telephone(valeur, contexte, parent),
  adresse_apprenant: rueFictive,
  code_postal_apprenant: lieuTire("code_postal", codePostalApprenant),
  code_commune_insee_apprenant: lieuTire("code_insee", codePostalApprenant),
  code_postal_de_naissance_apprenant: codePostalDeNaissance,
  code_commune_insee_de_naissance_apprenant: codePostalDeNaissance,
  sexe_apprenant: tirage(USAGES_TIRES.sexe),
  rqth_apprenant: tirage(USAGES_TIRES.rqth),
  date_rqth_apprenant: "vider",
  responsable_apprenant_mail1: emailJeune,
  responsable_apprenant_mail2: emailJeune,
  cause_exclusion_formation: texteFrequent(USAGE_CAUSE_EXCLUSION),
  nom_referent_handicap_formation: nom,
  prenom_referent_handicap_formation: nom,
  email_referent_handicap_formation: (valeur, contexte, parent) =>
    emailProDuParent(
      valeur,
      contexte,
      typeof parent === "object" && parent !== null
        ? {
            nom: (parent as Objet).nom_referent_handicap_formation,
            prenom: (parent as Objet).prenom_referent_handicap_formation,
          }
        : null
    ),
  cause_rupture_contrat: texteFrequent(USAGE_CAUSE_RUPTURE),
  cause_rupture_contrat_2: texteFrequent(USAGE_CAUSE_RUPTURE),
  cause_rupture_contrat_3: texteFrequent(USAGE_CAUSE_RUPTURE),
  cause_rupture_contrat_4: texteFrequent(USAGE_CAUSE_RUPTURE),
  error: (valeur) => texteFixe(valeur),
  "validation_errors[].message": messageDErreur,
};

function texte(valeur: unknown): string | undefined {
  return typeof valeur === "string" ? valeur : undefined;
}

export function personneDeLaFile(document: unknown, { communes }: Outils): Personne {
  const file = (typeof document === "object" && document !== null ? document : {}) as Objet;
  const codeInsee = texte(file.code_commune_insee_apprenant);
  return personne(
    texte(file.nom_apprenant),
    texte(file.prenom_apprenant),
    lireDateTexte(file.date_de_naissance_apprenant),
    communes.missionLocaleDeLInsee(codeInsee)
  );
}
