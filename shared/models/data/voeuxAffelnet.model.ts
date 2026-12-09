import type { CreateIndexesOptions, IndexSpecification } from "mongodb";
import { z } from "zod";
import { zObjectId } from "zod-mongodb-schema";

import { SIRET_REGEX, UAI_REGEX, YEAR_REGEX } from "../../constants";
import { zAdresse } from "../parts/adresseSchema";

const collectionName = "voeuxAffelnet";

const indexes: [IndexSpecification, CreateIndexesOptions][] = [
  [{ voeu_id: 1 }, {}],
  [{ revision: -1 }, {}],
  [{ "raw.ine": 1 }, {}],
  [{ deleted_at: 1 }, {}],
  [{ effectif_id: 1 }, {}],
  [{ organisme_formateur_id: 1, annee_scolaire_rentree: 1 }, {}],
];

const zVoeuAffelnetRaw = z.object({
  academie: z.string().nullish(),
  ine: z.string().nullish(),
  nom: z.string().nullish(),
  prenom_1: z.string().nullish(),
  prenom_2: z.string().nullish(),
  prenom_3: z.string().nullish(),
  adresse_1: z.string().nullish(),
  adresse_2: z.string().nullish(),
  adresse_3: z.string().nullish(),
  adresse_4: z.string().nullish(),
  code_postal: z.string().nullish(),
  ville: z.string().nullish(),
  pays: z.string().nullish(),
  telephone: z.string().nullish(),
  telephone_pro: z.string().nullish(),
  telephone_portable: z.string().nullish(),
  telephone_responsable_1: z.string().nullish(),
  telephone_responsable_2: z.string().nullish(),
  mail_responsable_1: z.string().nullish(),
  mail_responsable_2: z.string().nullish(),
  mnemonique_mef_origine: z.string().nullish(),
  code_mef_origine: z.string().nullish(),
  libelle_formation_origine: z.string().nullish(),
  code_origine_1: z.string().nullish(),
  libelle_option_1: z.string().nullish(),
  code_origine_2: z.string().nullish(),
  libelle_option_2: z.string().nullish(),
  code_lv1: z.string().nullish(),
  libelle_lv1: z.string().nullish(),
  code_lv2: z.string().nullish(),
  libelle_lv2: z.string().nullish(),
  code_uai_etab_origine: z.string().nullish(),
  type_etab_origine: z.string().nullish(),
  libelle_etab_origine: z.string().nullish(),
  ville_etab_origine: z.string().nullish(),
  code_uai_cio_origine: z.string().nullish(),
  libelle_cio_origine: z.string().nullish(),
  rang: z.string().nullish(),
  code_offre_formation: z.string().nullish(),
  code_mef: z.string().nullish(),
  bareme: z.string().nullish(),
  mnemonique_mef_offre_formation: z.string().nullish(),
  code_specialite_offre_formation: z.string().nullish(),
  libelle_formation: z.string().nullish(),
  code_enseignement: z.string().nullish(),
  libelle_enseignement: z.string().nullish(),
  candidature_internat: z.string().nullish(),
  demande_code_lv1: z.string().nullish(),
  demande_libelle_lv1: z.string().nullish(),
  demande_code_lv2: z.string().nullish(),
  demande_libelle_lv2: z.string().nullish(),
  code_uai_etab_accueil: z.string().nullish(),
  type_etab_accueil: z.string().nullish(),
  libelle_etab_accueil: z.string().nullish(),
  ville_etab_accueil: z.string().nullish(),
  siret_uai_gestionnaire: z.string().nullish(),
  cle_ministere_educatif: z.string().nullish(),
  uai_cio_etab_accueil: z.string().nullish(),
  uai_etatblissement_formateur: z.string().nullish(),
  uai_etablissement_responsable: z.string().nullish(),
  libelle_public_etablissement: z.string().nullish(),
  annee_scolaire_rentree: z.string().nullish(),
});
const zVoeuAffelnet = z.object({
  _id: zObjectId.describe("Identifiant unique MongoDB de l'instance voeu"),
  organisme_formateur_id: zObjectId.describe("Identifiant de l'organisme formateur").nullish(),
  organisme_responsable_id: zObjectId.describe("Identifiant de l'organisme responsable").nullish(),
  effectif_id: zObjectId.describe("Identifiant de l'effectif").nullish(),
  effectif_deca_id: zObjectId.describe("Identifiant de l'effectif DECA").nullish(),
  created_at: z.date({ description: "Date d'ajout en base de données" }),
  updated_at: z.date({ description: "Date de mise à jour" }),
  deleted_at: z.date({ description: "Date de suppresion du voeux" }).nullish(),
  is_contacted: z.boolean({ description: "Indique si le jeune a été contacté" }),
  formation_catalogue_id: zObjectId.nullish(),
  academie_code: z.string().nullish().describe("Code de l'académie du voeu"),
  annee_scolaire_rentree: z
    .string({
      description: `Année scolaire du voeux`,
    })
    .regex(YEAR_REGEX)
    .nullish(),
  raw: zVoeuAffelnetRaw,
  history: z.array(
    z.object({
      created_at: z.date(),
      raw: zVoeuAffelnetRaw,
    })
  ),
  _computed: z.object({
    formation: z.object({
      libelle: z.string().nullish(),
      rncp: z.string().nullish(),
      cfd: z.string().nullish(),
    }),
    organisme: z
      .object({
        region: zAdresse.shape.region.nullish(),
        departement: zAdresse.shape.departement.nullish(),
        academie: zAdresse.shape.academie.nullish(),
        reseaux: z.array(z.string()).describe("Réseaux du CFA, s'ils existent").nullish(),
        bassinEmploi: z.string({}).nullish(),

        // 2 champs utiles seulement pour les indicateurs v1
        // à supprimer avec les prochains dashboards indicateurs/effectifs pour utiliser organisme_id
        uai: z
          .string({
            description: "Code UAI de l'établissement",
          })
          .regex(UAI_REGEX)
          .nullish(),
        siret: z
          .string({
            description: "N° SIRET de l'établissement",
          })
          .regex(SIRET_REGEX)
          .nullish(),
        fiable: z
          .boolean({
            description: `organismes.fiabilisation_statut == "FIABLE" && ferme != false`,
          })
          .nullish(),
      })
      .nullish(),
  }),
});

export type IVoeuAffelnet = z.output<typeof zVoeuAffelnet>;
export type IVoeuAffelnetRaw = z.output<typeof zVoeuAffelnet.shape.raw>;
export default { zod: zVoeuAffelnet, indexes, collectionName };
