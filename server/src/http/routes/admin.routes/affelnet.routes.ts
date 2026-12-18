import * as Boom from "@hapi/boom";
import { PromisePool } from "@supercharge/promise-pool";
import { parse } from "csv-parse/sync";
import express from "express";
import { ObjectId } from "mongodb";
import multer from "multer";
import { getAcademieById } from "shared/constants";
import { COLONNES_AFFELNET_CONSERVEES, IVoeuAffelnet, IVoeuAffelnetRaw } from "shared/models/data/voeuxAffelnet.model";
import { getPremiereCampagneAffelnetConservee } from "shared/utils/campagnesAffelnet";

import { findDeletedVoeux } from "@/common/actions/affelnet.actions";
import { generateOrganismeComputed } from "@/common/actions/organismes/organismes.actions";
import parentLogger from "@/common/logger";
import { formationsCatalogueDb, organismesDb, voeuxAffelnetDb } from "@/common/model/collections";
import { createErrorAggregator } from "@/common/utils/errorAggregator";
import { returnResult, RouteHandler } from "@/http/middlewares/helpers";

export const AFFELNET_HEADER = [
  "academie",
  "ine",
  "nom",
  "prenom_1",
  "prenom_2",
  "prenom_3",
  "adresse_1",
  "adresse_2",
  "adresse_3",
  "adresse_4",
  "code_postal",
  "ville",
  "pays",
  "telephone",
  "telephone_pro",
  "telephone_portable",
  "telephone_responsable_1",
  "telephone_responsable_2",
  "mail_responsable_1",
  "mail_responsable_2",
  "mnemonique_mef_origine",
  "code_mef_origine",
  "libelle_formation_origine",
  "code_origine_1",
  "libelle_option_1",
  "code_origine_2",
  "libelle_option_2",
  "code_lv1",
  "libelle_lv1",
  "code_lv2",
  "libelle_lv2",
  "code_uai_etab_origine",
  "type_etab_origine",
  "libelle_etab_origine",
  "ville_etab_origine",
  "code_uai_cio_origine",
  "libelle_cio_origine",
  "rang",
  "code_offre_formation",
  "code_mef",
  "bareme",
  "mnemonique_mef_offre_formation",
  "code_specialite_offre_formation",
  "libelle_formation",
  "code_enseignement",
  "libelle_enseignement",
  "candidature_internat",
  "demande_code_lv1",
  "demande_libelle_lv1",
  "demande_code_lv2",
  "demande_libelle_lv2",
  "code_uai_etab_accueil",
  "type_etab_accueil",
  "libelle_etab_accueil",
  "ville_etab_accueil",
  "siret_uai_gestionnaire",
  "cle_ministere_educatif",
  "uai_cio_etab_accueil",
  "uai_etatblissement_formateur",
  "uai_etablissement_responsable",
  "libelle_public_etablissement",
  "annee_scolaire_rentree",
];

const logger = parentLogger.child({
  module: "affelnet-route-admin",
});

// Check right directory in docker
const storage = multer.memoryStorage();
const upload = multer({ storage: storage });

export default () => {
  const router = express.Router();

  router.post("/create", upload.single("csvfile"), returnResult(createVoeux));

  return router;
};

const garderColonnesLues = (ligne: Record<string, string>): IVoeuAffelnetRaw =>
  Object.fromEntries(COLONNES_AFFELNET_CONSERVEES.map((colonne) => [colonne, ligne[colonne]]));

const parseCsvFile = async (buffer: Buffer) => {
  const records = parse<Record<string, string>>(buffer, {
    columns: AFFELNET_HEADER,
    skip_empty_lines: true,
    delimiter: ";",
  });
  return records.map(garderColonnesLues);
};

const createVoeux: RouteHandler = async (req) => {
  const file = req.file;
  if (!file) {
    throw Boom.badRequest("No file uploaded.");
  }

  const parsedCSV: Array<IVoeuAffelnetRaw> = await parseCsvFile(file.buffer);
  const currentDate = new Date();
  const premiereCampagne = getPremiereCampagneAffelnetConservee(currentDate);
  const lignes = parsedCSV.filter((voeu) => Number(voeu.annee_scolaire_rentree) >= premiereCampagne);
  if (lignes.length < parsedCSV.length) {
    logger.warn(
      { ignorees: parsedCSV.length - lignes.length, premiereCampagne },
      "Import Affelnet : lignes de campagnes non conservées ignorées"
    );
  }
  if (lignes.length === 0) {
    throw Boom.badRequest(`Aucune ligne d'une campagne conservée, à partir de ${premiereCampagne}.`);
  }
  const errors = createErrorAggregator("admin-import-voeux-affelnet");

  await PromisePool.withConcurrency(100)
    .for(lignes)
    .process(async (voeuRaw: IVoeuAffelnetRaw) => {
      const voeu: IVoeuAffelnet = {
        _id: new ObjectId(),
        organisme_formateur_id: null,
        organisme_responsable_id: null,
        formation_catalogue_id: null,
        created_at: currentDate,
        updated_at: currentDate,
        is_contacted: false,
        annee_scolaire_rentree: voeuRaw.annee_scolaire_rentree,
        raw: voeuRaw,
        _computed: {
          formation: {},
          organisme: {},
        },
      };

      if (!voeuRaw.cle_ministere_educatif) {
        logger.error(`Pas de cle_ministere_educatif`);
        return;
      }

      const formationsCatalogue = await formationsCatalogueDb().findOne(
        {
          cle_ministere_educatif: voeuRaw.cle_ministere_educatif,
        },
        {
          projection: {
            etablissement_gestionnaire_siret: 1,
            etablissement_gestionnaire_uai: 1,
            etablissement_formateur_siret: 1,
            etablissement_formateur_uai: 1,
            onisep_intitule: 1,
            rncp_code: 1,
            cfd: 1,
          },
        }
      );

      if (
        !formationsCatalogue ||
        !formationsCatalogue.etablissement_gestionnaire_uai ||
        !formationsCatalogue.etablissement_gestionnaire_siret ||
        !formationsCatalogue.etablissement_formateur_uai ||
        !formationsCatalogue.etablissement_formateur_siret
      ) {
        logger.error(`${voeuRaw.cle_ministere_educatif} not found`);
        return;
      }
      voeu.formation_catalogue_id = formationsCatalogue._id;
      voeu._computed.formation.libelle = formationsCatalogue.onisep_intitule;
      voeu._computed.formation.rncp = formationsCatalogue.rncp_code;
      voeu._computed.formation.cfd = formationsCatalogue.cfd;

      const orgaResponsable = await organismesDb().findOne({
        uai: formationsCatalogue.etablissement_gestionnaire_uai,
        siret: formationsCatalogue.etablissement_gestionnaire_siret,
      });

      const orgaFormateur = await organismesDb().findOne({
        uai: formationsCatalogue.etablissement_formateur_uai,
        siret: formationsCatalogue.etablissement_formateur_siret,
      });

      if (!orgaFormateur || !orgaResponsable) {
        logger.error(
          `${formationsCatalogue.etablissement_gestionnaire_uai}/${formationsCatalogue.etablissement_gestionnaire_siret} or ${formationsCatalogue.etablissement_formateur_uai}/${formationsCatalogue.etablissement_formateur_siret} not found`
        );
        return;
      }

      voeu._computed.organisme = generateOrganismeComputed(orgaFormateur);

      voeu.organisme_formateur_id = orgaFormateur._id;
      voeu.organisme_responsable_id = orgaResponsable._id;
      voeu.academie_code = voeuRaw.academie ? getAcademieById(voeuRaw.academie)?.code : undefined;

      const previous = await voeuxAffelnetDb().findOne({
        "raw.ine": voeuRaw.ine,
        "raw.cle_ministere_educatif": voeuRaw.cle_ministere_educatif,
        annee_scolaire_rentree: voeuRaw.annee_scolaire_rentree,
      });
      try {
        if (!previous) {
          await voeuxAffelnetDb().insertOne(voeu);
        } else {
          await voeuxAffelnetDb().updateOne(
            { _id: previous._id },
            {
              $set: {
                organisme_formateur_id: voeu.organisme_formateur_id,
                organisme_responsable_id: voeu.organisme_responsable_id,
                formation_catalogue_id: voeu.formation_catalogue_id,
                is_contacted: false,
                _computed: voeu._computed,
                raw: voeu.raw,
                updated_at: currentDate,
              },
              $unset: { deleted_at: "" },
            }
          );
        }
      } catch (e) {
        logger.error({ err: e }, "Échec de mise à jour d'un voeu Affelnet");
        errors.record(e);
      }
    });

  errors.ok(lignes.length - errors.failed);
  errors.flush();

  logger.info("Voeux mis à jour");
  logger.info("Lancement de la recherche des voeux supprimés");
  const campagne = lignes.reduce((max, voeu) => Math.max(max, Number(voeu.annee_scolaire_rentree)), 0);
  await findDeletedVoeux(currentDate, String(campagne));
  logger.info("Fin de la recherche des voeux supprimés");
  return;
};
