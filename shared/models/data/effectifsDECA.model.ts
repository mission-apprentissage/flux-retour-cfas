import type { CreateIndexesOptions, IndexSpecification } from "mongodb";
import { z } from "zod";
import { zObjectId } from "zod-mongodb-schema";

import { zApprenant } from "./effectifs/apprenant.part";
import { zContrat } from "./effectifs/contrat.part";
import { zFormationEffectif } from "./effectifs/formation.part";
import { zEffectifAnneeScolaire, zEffectifComputedOrganisme, zEffectifComputedStatut } from "./effectifs.model";

const collectionName = "effectifsDECA";

const indexes: [IndexSpecification, CreateIndexesOptions][] = [
  [
    {
      organisme_id: 1,
      annee_scolaire: 1,
      id_erp_apprenant: 1,
    },
    {
      unique: true,
    },
  ],
  [
    {
      "apprenant.nom": "text",
      "apprenant.prenom": "text",
      annee_scolaire: "text",
      id_erp_apprenant: "text",
    },
    {
      name: "nom_prenom_annsco_iderp_text",
      default_language: "french",
      collation: {
        locale: "simple", // simple binary comparison
        strength: 1, // case and accent insensitive
      },
    },
  ],
  [{ organisme_id: 1, created_at: 1 }, {}],
  [{ annee_scolaire: 1 }, { name: "annee_scolaire" }],
  [{ id_erp_apprenant: 1 }, { name: "id_erp_apprenant" }],
  [{ date_de_naissance: 1 }, { name: "date_de_naissance" }],
  [{ "formation.cfd": 1 }, { name: "formation.cfd" }],
  [
    { "apprenant.nom": 1 },
    {
      name: "nom",
      collation: {
        locale: "fr",
        strength: 1, // case and accent insensitive
      },
    },
  ],
  [
    { "apprenant.prenom": 1 },
    {
      name: "prenom",
      collation: {
        locale: "fr",
        strength: 1, // case and accent insensitive
      },
    },
  ],
  [{ source: 1 }, { name: "source" }],
  [{ source_organisme_id: 1 }, { name: "source_organisme_id" }],
  [{ created_at: 1 }, { name: "created_at" }],
  [{ transmitted_at: 1 }, {}],
  [{ "_computed.organisme.region": 1 }, {}],
  [{ "_computed.organisme.departement": 1, "formation.date_entree": 1 }, {}],
  [{ "_computed.organisme.academie": 1 }, {}],
  [{ "_computed.organisme.bassinEmploi": 1 }, {}],
  [{ "_computed.organisme.reseaux": 1 }, {}],
  [{ "_computed.organisme.uai": 1 }, {}],
  [{ "_computed.organisme.siret": 1 }, {}],
  [{ "_computed.organisme.fiable": 1, annee_scolaire: 1 }, {}],
  [{ "_computed.formation.codes_rome": 1 }, {}],
  [{ "_computed.formation.opcos": 1 }, {}],
  [{ "apprenant.adresse.mission_locale_id": 1, annee_scolaire: 1 }, {}],
  [{ etablissement_formation_siret: 1, annee_scolaire: 1 }, { name: "etablissement_formation_siret_annee_scolaire" }],
  [
    { organisme_responsable_id: 1, id_erp_apprenant: 1, annee_scolaire: 1 },
    { name: "fleche_responsable_id_erp_annee", partialFilterExpression: { fleche: { $exists: true } } },
  ],
  [
    { organisme_responsable_id: 1, deca_raw_id: 1 },
    { name: "fleche_responsable_deca_raw_id", partialFilterExpression: { fleche: { $exists: true } } },
  ],
];

const zodOverride = {
  apprenant: z.object({
    situation_avant_contrat: z.number().nullish(),
    telephone: z.string().nullish(),
    nationalite: z.number().nullish(),
    adresse: z.record(z.unknown()).nullish(),
  }),
  formation: z.object({
    cfd: z.string().nullish(),
  }),
  contrat: z.object({
    type_employeur: z.number().nullish(),
  }),
};

export const zEffectifDECA = z.object({
  _id: zObjectId.describe("Identifiant MongoDB de l'effectifDeca"),
  deca_raw_id: zObjectId.describe("Identifiant decaraw associé à cet effectif"),
  organisme_id: zObjectId.describe("Organisme id (lieu de formation de l'apprenant pour la v3)"),
  organisme_responsable_id: zObjectId.describe("Organisme responsable id").nullish(),
  organisme_formateur_id: zObjectId.describe("Organisme formateur id").nullish(),
  etablissement_formation_siret: z
    .string()
    .describe("SIRET du lieu principal de formation déclaré au contrat DECA, brut (non résolu, non routé)")
    .nullish(),
  fleche: z
    .object({
      regle: z.enum(["lieu_declare", "erp_formateur"]),
      le: z.date(),
      annule_le: z.date().optional(),
    })
    .describe("Fléchage du contrat de l'organisme responsable vers son établissement de formation")
    .optional(),

  id_erp_apprenant: z.string({
    description: "Identifiant de l'apprenant dans l'erp",
  }),
  source: z.string({
    description: "Source du dossier apprenant (Ymag, Gesti, TDB_MANUEL, TDB_FILE...)",
  }),
  source_organisme_id: z
    .string({
      description: "Identifiant de l'organisme id source transmettant",
    })
    .nullish(),
  annee_scolaire: zEffectifAnneeScolaire,
  apprenant: zApprenant.merge(zodOverride.apprenant),
  formation: zFormationEffectif.merge(zodOverride.formation).nullish(),
  contrats: z
    .array(zContrat.merge(zodOverride.contrat), {
      // Note: anciennement dans apprenant.contrats
      description: "Historique des contrats de l'apprenant",
    })
    .nullish(),
  // TODO: remove any
  is_lock: z.any(),

  updated_at: z.date({ description: "Date de mise à jour en base de données" }).nullish(),
  created_at: z.date({ description: "Date d'ajout en base de données" }).nullish(),
  transmitted_at: z.date({ description: "Date de transmission de l'effectif" }).nullish(),
  archive: z
    .boolean({
      description: "Dossier apprenant est archivé (rétention maximum 5 ans)",
    })
    .nullish(),
  validation_errors: z
    .array(
      z.object({
        fieldName: z.string({ description: "Nom du champ en erreur" }).nullish(),
        type: z.string({ description: "Type d'erreur" }).nullish(),
        inputValue: z.string({ description: "Valeur fournie en entrée" }).nullish(),
        message: z.string({ description: "Message de l'erreur" }).nullish(),
      }),
      {
        description: "Erreurs de validation de cet effectif",
      }
    )
    .nullish(),
  _computed: z
    .object(
      {
        organisme: zEffectifComputedOrganisme.nullish(),
        formation: z
          .object({
            codes_rome: z.array(z.string()).nullish(),
            opcos: z.array(z.string()).nullish(),
          })
          .nullish(),
        // @TODO: nullish en attendant la migration et passage en nullable ensuite (migration: 20240305085918-effectifs-types.ts)
        statut: zEffectifComputedStatut.nullish(),
      },
      {
        description: "Propriétés calculées ou récupérées d'autres collections",
      }
    )
    .nullish(),
  is_deca_compatible: z.boolean().nullish(),
});

export type IEffectifDECA = z.output<typeof zEffectifDECA>;

export default { zod: zEffectifDECA, indexes, collectionName };
