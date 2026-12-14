import type { CreateIndexesOptions, IndexSpecification } from "mongodb";
import { z } from "zod";
import { zObjectId } from "zod-mongodb-schema";

import { YEAR_REGEX } from "../../constants";

import { zEffectifComputedOrganisme } from "./effectifs.model";

const collectionName = "voeuxAffelnet";

const indexes: [IndexSpecification, CreateIndexesOptions][] = [
  [{ "raw.ine": 1 }, {}],
  [{ annee_scolaire_rentree: 1, "raw.nom": 1, "raw.prenom_1": 1 }, {}],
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
  telephone_responsable_1: z.string().nullish(),
  telephone_responsable_2: z.string().nullish(),
  mail_responsable_1: z.string().nullish(),
  mail_responsable_2: z.string().nullish(),
  type_etab_origine: z.string().nullish(),
  libelle_etab_origine: z.string().nullish(),
  ville_etab_origine: z.string().nullish(),
  type_etab_accueil: z.string().nullish(),
  libelle_etab_accueil: z.string().nullish(),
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
  _computed: z.object({
    formation: z.object({
      libelle: z.string().nullish(),
      rncp: z.string().nullish(),
      cfd: z.string().nullish(),
    }),
    organisme: zEffectifComputedOrganisme.nullish(),
  }),
});

export type IVoeuAffelnet = z.output<typeof zVoeuAffelnet>;
export type IVoeuAffelnetRaw = z.output<typeof zVoeuAffelnet.shape.raw>;
export const COLONNES_AFFELNET_CONSERVEES = Object.keys(zVoeuAffelnetRaw.shape) as Array<keyof IVoeuAffelnetRaw>;
export default { zod: zVoeuAffelnet, indexes, collectionName };
