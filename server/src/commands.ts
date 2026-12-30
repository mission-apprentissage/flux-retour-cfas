import crypto from "node:crypto";
import path from "node:path";

import { captureException } from "@sentry/node";
import { program } from "commander";
import { addJob, startJobProcessor as startJobProcessorFn } from "job-processor";
import { ObjectId } from "mongodb";

import { getErrorMessage } from "@/common/utils/errorUtils";
import { lireSaisieMasquee } from "@/common/utils/saisieMasquee";

import { createSipaVnextUser, deleteSipaVnextUser } from "./common/actions/sipa-vnext-comptes.actions";
import { createSipaUser, deleteSipaUser } from "./common/actions/sipa.actions";
import { apiAlternanceClient } from "./common/apis/apiAlternance/client";
import logger from "./common/logger";
import { modelDescriptors } from "./common/model/collections";
import { closeMongodbConnection, configureDbSchemaValidation, getDatabase } from "./common/mongodb";
import { closeSentry } from "./common/services/sentry/sentry";
import { sleep } from "./common/utils/asyncUtils";
import config from "./config";
import createServer from "./http/server";
import { createHttpTerminator } from "./http/terminator";
import { startEffectifQueueProcessor } from "./jobs/ingestion/process-ingestion";
import { exporterAnonymise } from "./jobs/preprod/anonymisation/export";
import { FluxRefuse, importerAnonymise } from "./jobs/preprod/anonymisation/import";
import { crons, registry } from "./jobs/registry";

async function applyDbSchemaValidation() {
  await configureDbSchemaValidation(modelDescriptors, { level: "strict", onIndexBuild: "warn" });
}

/** Le worker de jobs est unique : attendre plus longtemps retarderait tous les crons. */
const ATTENTE_MAX_JOBS_MS = 30 * 60_000;

/** Processus de traitement : pendant une panne d'api-alternance, attendre plutôt qu'écrire des données incomplètes. */
function attendreLesPannesApiAlternance(plafondMs = Infinity) {
  apiAlternanceClient.attendreLesPannes(Math.min(config.apiAlternance.attenteMaxHeures * 3_600_000, plafondMs));
}

async function startJobProcessor(signal: AbortSignal) {
  logger.info(`Process jobs queue - start`);
  await startJobProcessorFn(signal);
  logger.info(`Processor shut down`);
}

function createProcessExitSignal() {
  const abortController = new AbortController();

  let shutdownInProgress = false;
  ["SIGINT", "SIGTERM", "SIGQUIT"].forEach((signal) => {
    (process as unknown as NodeJS.EventEmitter).on(signal, async () => {
      try {
        if (shutdownInProgress) {
          const message = `Server shut down (FORCED) (signal=${signal})`;
          logger.warn(message);
          // eslint-disable-next-line no-process-exit
          process.exit(1);
        }

        shutdownInProgress = true;
        logger.info(`Server is shutting down (signal=${signal})`);
        abortController.abort();
      } catch (err) {
        captureException(err);
        logger.error({ err }, "error during shutdown");
      }
    });
  });

  return abortController.signal;
}

program
  .configureHelp({
    sortSubcommands: true,
  })
  .showSuggestionAfterError()
  .hook("preAction", (_, actionCommand) => {
    const command = actionCommand.name();
    // on définit le module du logger en global pour distinguer les logs des jobs
    if (command !== "start") {
      logger.fields.module = `cli:${command}`;
    }
  })
  .hook("postAction", async () => {
    await closeMongodbConnection();
    await closeSentry();

    setTimeout(() => {
      // Make sure to exit, even if we didn't close all ressources cleanly
      // eslint-disable-next-line no-process-exit
      process.exit(1);
    }, 60_000).unref();
  });

program
  .command("start")
  .option("--withProcessor", "Exécution du processor également")
  .description("Démarre le serveur HTTP")
  .action(async ({ withProcessor = false }) => {
    try {
      const signal = createProcessExitSignal();

      await applyDbSchemaValidation();
      const server = await createServer();
      const httpServer = server.listen(config.port, () =>
        logger.info(`Server ready and listening on port ${config.port}`)
      );

      const terminator = createHttpTerminator(httpServer);

      if (signal.aborted) {
        await terminator.terminate();
        return;
      }

      const tasks = [
        new Promise<void>((resolve, reject) => {
          signal.addEventListener("abort", async () => {
            try {
              await terminator.terminate();
              logger.warn("Server shut down");
              resolve();
            } catch (err) {
              reject(err);
            }
          });
        }),
      ];

      if (withProcessor) {
        tasks.push(startJobProcessor(signal));
      }

      await Promise.all(tasks);
    } catch (err) {
      logger.error(err);
      throw err;
    }
  });

program
  .command("queue_processor:start")
  .description("Démarre le démon qui traite les effectifs en attente")
  .action(async () => {
    const signal = createProcessExitSignal();
    await applyDbSchemaValidation();

    if (config.disable_processors) {
      // The processor will exit, and be restarted by docker every day
      await sleep(24 * 3_600_000, signal);
      return;
    }

    attendreLesPannesApiAlternance();
    try {
      return await startEffectifQueueProcessor(signal);
    } catch (err) {
      captureException(err);
      logger.error(err);
    }
  });

program
  .command("job_processor:start")
  .description("Run job processor")
  .action(async () => {
    const signal = createProcessExitSignal();
    await applyDbSchemaValidation();
    if (config.disable_processors) {
      // The processor will exit, and be restarted by docker every day
      await sleep(24 * 3_600_000, signal);
      return;
    }

    attendreLesPannesApiAlternance(ATTENTE_MAX_JOBS_MS);
    await startJobProcessor(signal);
  });

function createJobAction(name: string) {
  return async (options: Record<string, unknown>) => {
    try {
      const { queued, ...payload } = options;
      const exitCode = await addJob({
        name,
        queued: queued === true,
        payload,
      });

      if (exitCode) {
        program.error("Command failed", { exitCode });
      }
    } catch (err) {
      logger.error(err);
      program.error("Command failed", { exitCode: 2 });
    }
  };
}

program
  .command("hydrate:daily")
  .description("Manually trigger the daily cron job")
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("hydrate:daily"));

program
  .command("hydrate:daily-mission-locale-stats")
  .description(
    "Crée les photos ML quotidiennes absentes depuis le premier dossier ou la première photo, sans réécrire les photos existantes"
  )
  .option(
    "--champs <champs...>",
    "Pose aussi sur les photos existantes ces champs ajoutés aux photos, sous la forme stats.<champ> ou segments.<segment>.<champ>. Les dossiers purgés y entrent dans leur état au moment de la purge"
  )
  .option("--depuis <date>", "Premier jour traité, AAAA-MM-JJ, nécessaire pour poser stats ou segments entiers")
  .option("--jusqua <date>", "Dernier jour traité, AAAA-MM-JJ")
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("hydrate:daily-mission-locale-stats"));

program
  .command("db:validate")
  .description("Validate Documents")
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("db:validate"));

program.command("migrations:up").description("Run migrations up").action(createJobAction("migrations:up"));

program
  .command("migrations:status")
  .description("Check migrations status")
  .action(createJobAction("migrations:status"));

program
  .command("migrations:create")
  .description("Run migrations create")
  .requiredOption("-d, --description <string>", "description")
  .action(createJobAction("migrations:create"));

program
  .command("indexes:create")
  .description("Creation des indexes mongo")
  .option("-d, --drop", "Supprime les indexes existants avant de les recréer")
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("indexes:create"));

program
  .command("indexes:recreate")
  .description("Drop and recreate indexes")
  .option("-d, --drop", "Drop indexes before recreating them")
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("indexes:recreate"));

program
  .command("sipa:user:create")
  .description("Crée un compte SIPA")
  .requiredOption("-u, --username <username>", "identifiant (alphanumérique + . - _, max 64 caractères)")
  .option("-p, --password <password>", "mot de passe (20 à 128 caractères), généré aléatoirement si absent")
  .action(async ({ username, password }) => {
    const finalPassword = password ?? crypto.randomBytes(24).toString("base64url");
    try {
      await createSipaUser(username, finalPassword);
    } catch (err) {
      program.error(getErrorMessage(err) || "Command failed", { exitCode: 2 });
    }
    console.log(`Compte SIPA créé : ${username}`);
    if (!password) {
      console.log(`Mot de passe généré (affiché une seule fois, à ranger dans le coffre) : ${finalPassword}`);
    }
  });

program
  .command("sipa:user:delete")
  .description("Supprime un compte SIPA")
  .requiredOption("-u, --username <username>", "identifiant du compte à supprimer")
  .action(async ({ username }) => {
    try {
      await deleteSipaUser(username);
    } catch (err) {
      program.error(getErrorMessage(err) || "Command failed", { exitCode: 2 });
    }
    console.log(`Compte SIPA supprimé : ${username}`);
  });

program
  .command("sipa:vnext:user:create")
  .description("Crée un compte SIPA vnext (bac à sable de recette, données fictives seulement)")
  .requiredOption("-u, --username <username>", "identifiant (alphanumérique + . - _, max 64 caractères)")
  .option("--password-hash", "reprend un hash sha512crypt existant, demandé en saisie masquée", false)
  .action(async ({ username, passwordHash }) => {
    const motDePasse = passwordHash ? null : crypto.randomBytes(24).toString("base64url");
    try {
      const secret = motDePasse
        ? { password: motDePasse }
        : { passwordHash: await lireSaisieMasquee("Hash sha512crypt du compte : ") };
      await createSipaVnextUser(username, secret);
    } catch (err) {
      program.error(getErrorMessage(err) || "Command failed", { exitCode: 2 });
    }
    console.log(`Compte SIPA vnext créé : ${username}`);
    if (motDePasse) {
      console.log(`Mot de passe généré (affiché une seule fois, à ranger dans le coffre) : ${motDePasse}`);
    }
  });

program
  .command("sipa:vnext:user:delete")
  .description("Supprime un compte SIPA vnext")
  .requiredOption("-u, --username <username>", "identifiant du compte à supprimer")
  .action(async ({ username }) => {
    try {
      await deleteSipaVnextUser(username);
    } catch (err) {
      program.error(getErrorMessage(err) || "Command failed", { exitCode: 2 });
    }
    console.log(`Compte SIPA vnext supprimé : ${username}`);
  });

program
  .command("db:find-invalid-documents")
  .description("Recherche des documents invalides")
  .requiredOption("-c, --collection <name>", "the collection to search for invalid documents")
  .option("--limit <n>", "Nombre maximal de documents invalides à détailler", Number)
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("db:find-invalid-documents"));

program
  .command("process:effectifs-queue")
  .description("Traite les effectifs en attente")
  .option("-f, --force", "Force le re-traitement des effectifs déjà traités")
  .option(
    "-l, --limit <number>",
    "Limite le nombre d'éléments traités (100 par défaut, 0 pour désactiver (attention, charge tous les effectifs en mémoire))",
    (value) => parseInt(value)
  )
  .option(
    "-s, --since <date>",
    "Prend les éléments à partir d'une certaine date (created_at)",
    (value) => new Date(value)
  )
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("process:effectifs-queue"));

program
  .command("process:effectifs-queue:single")
  .description("Traite un effectifQueue")
  .requiredOption("--id <effectifQueueId>", "ID de l'effectifQueue à traiter", (value) => new ObjectId(value))
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("process:effectifs-queue:single"));

program
  .command("process:effectifs-queue:remove-duplicates")
  .description("Supprime les dossiers en doublons des effectifs, en ne gardant que le plus récent")
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("process:effectifs-queue:remove-duplicates"));

program
  .command("clear:queue-orphans")
  .description(
    "Purge one-shot des orphelins d'effectifsQueue (sans organisme_id) : 15 derniers computed_day par source et filet calendaire, par lots"
  )
  .option("--batch-size <number>", "Taille des lots de suppression", Number)
  .option("--sleep-ms <number>", "Pause entre chaque lot (ms)", Number)
  .option("--nb-days-to-keep <number>", "Nombre de jours conservés par source", Number)
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("clear:queue-orphans"));

program
  .command("preprod:export-anonymise")
  .description("Écrit sur la sortie standard la base anonymisée, pour la synchro de la preprod")
  .action(async () => {
    if (!config.log.stderr) {
      program.error("MNA_TDB_LOG_STDERR=true est requis : la sortie standard est réservée au flux", { exitCode: 2 });
    }
    if (process.stdout.isTTY) {
      program.error("La sortie standard doit être redirigée vers l'import", { exitCode: 2 });
    }
    try {
      const rapport = await exporterAnonymise({
        db: getDatabase(),
        sortie: process.stdout,
        secret: config.anonymisation.secret,
      });
      logger.info({ rapport }, "Export anonymisé terminé");
    } catch (err) {
      logger.error({ err }, "Export anonymisé en échec");
      program.error("Export anonymisé en échec", { exitCode: 2 });
    }
  });

program
  .command("preprod:import-anonymise")
  .description("Remplace la base par le flux anonymisé lu sur l'entrée standard, en preprod")
  .action(async () => {
    if (process.stdin.isTTY) {
      program.error("L'entrée standard doit venir de l'export anonymisé", { exitCode: 3 });
    }
    try {
      const rapport = await importerAnonymise({ db: getDatabase(), entree: process.stdin, env: config.env });
      await applyDbSchemaValidation();
      logger.info({ rapport }, "Import anonymisé terminé");
    } catch (err) {
      logger.error({ err }, "Import anonymisé en échec");
      const refus = err instanceof FluxRefuse;
      program.error(refus ? err.message : "Import anonymisé en échec", { exitCode: refus ? 3 : 2 });
    }
  });

program
  .command("hydrate:transmission-daily")
  .description("Calcule le rapport quotidien des transmissions de la veille, ou d'un jour des 14 derniers")
  .option("--day <AAAA-MM-JJ>", "Jour à recalculer")
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("hydrate:transmission-daily"));

program
  .command("dev:generate-open-api")
  .description("Création/maj du fichier open-api.json")
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("dev:generate-open-api"));

program
  .command("populate:reseaux")
  .description("Populate reséaux collection")
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("populate:reseaux"));

program.command("init:dev").description("Initialisation du projet en local").action(createJobAction("init:dev"));

/**
 * Job de purge des queues
 */
program
  .command("purge:queues")
  .description("Purge des queues")
  .option("--nbDaysToKeep <number>", "Nombre de jours à conserver", Number, 15)
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("purge:queues"));

program
  .command("purge:effectifs-anciens")
  .description("Supprime les effectifs ERP et DECA finis depuis plus de deux ans, en gardant des compteurs agrégés")
  .option("--dry-run", "Compte par année scolaire et par source sans supprimer", false)
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("purge:effectifs-anciens"));

program
  .command("purge:ml-dossiers-masques")
  .description("Supprime les dossiers ML masqués sans trace humaine dont le jeune n'est pas rupturant, avec leurs logs")
  .option("--dry-run", "Compte les dossiers et les logs à supprimer sans rien écrire", false)
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("purge:ml-dossiers-masques"));

program
  .command("purge:dossiers-suivi")
  .description(
    "Supprime les dossiers ML masqués sans trace, puis les dossiers ML et France Travail rompus ou créés depuis plus de deux ans"
  )
  .option("--dry-run", "Compte les dossiers et les logs à supprimer sans rien écrire", false)
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("purge:dossiers-suivi"));

program
  .command("purge:voeux-affelnet")
  .description("Supprime les vœux Affelnet des campagnes plus anciennes que les deux dernières rentrées")
  .option("--dry-run", "Compte les vœux à supprimer par campagne sans rien écrire", false)
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("purge:voeux-affelnet"));

program
  .command("classifier:score-effectifs")
  .description("Score les effectifs ML existants sans score via le classifier")
  .option("--dryRun", "Mode simulation sans écriture", false)
  .option("-l, --limit <number>", "Limiter le nombre d'effectifs", (n) => parseInt(n, 10))
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("classifier:score-effectifs"));

program
  .command("effectifs:doublons-obsoletes")
  .description("Rapporte les effectifs en doublon obsolètes après changement d'organisme formateur")
  .option("--seuil-jours <number>", "Jours sans transmission au-delà desquels une fiche est supprimable", (n) =>
    parseInt(n, 10)
  )
  .option(
    "--appliquer",
    "Re-pointe les dossiers ML, France Travail et vœux des fiches supprimables vers la fiche récente, puis les archive et les supprime",
    false
  )
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("effectifs:doublons-obsoletes"));

program
  .command("tmp:retablir-deca-fichier")
  .description("Rétablit dans DECA les organismes sortis de DECA par des imports par fichier seulement")
  .option("--appliquer", "Écrit les changements après une sauvegarde datée, au lieu de simuler", false)
  .option("--restaurer <collection>", "Annule un rétablissement à partir de sa collection de sauvegarde")
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("tmp:retablir-deca-fichier"));

program
  .command("tmp:mesurer-perimetre-televersement")
  .description("Compte les imports par fichier passés que le contrôle de périmètre refuserait")
  .option("--mois <number>", "Nombre de mois d'imports à rejouer", (n) => parseInt(n, 10))
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("tmp:mesurer-perimetre-televersement"));

/**
 * Job de lancement des scripts de fiabilisation des couples UAI SIRET
 */
program
  .command("fiabilisation:uai-siret:run")
  .description("Lancement des scripts de fiabilisation des couples UAI SIRET")
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("fiabilisation:uai-siret:run"));

/**
 * Job de suppression des inscrits sans contrats dans ce statut depuis un nb de jours donné
 */
program
  .command("fiabilisation:effectifs:transform-inscritsSansContrats-en-abandons-depuis")
  .description("Suppression des inscrits sans contrats dans ce statut depuis un nombre de jours donné")
  .option("--nbJours <number>", "Nombre de jours dans le statut", (n) => parseInt(n, 10), 90)
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("fiabilisation:effectifs:transform-inscritsSansContrats-en-abandons-depuis"));

program
  .command("send-mission-locale-weekly-recap")
  .description("Envoi des emails hebdomadaires aux missions locales")
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("send-mission-locale-weekly-recap"));

program
  .command("hydrate:contrats-deca-raw")
  .description("Manually trigger the creation of deca effectifs (production uniquement, sauf --dryRun)")
  .option(
    "--dryRun",
    "Lit sans écrire : un log par contrat (responsable vs établissement de formation) puis un bilan",
    false
  )
  .option("-l, --limit <number>", "Limiter le nombre de contrats lus", (n) => parseInt(n, 10))
  .option(
    "--after <id>",
    "Reprendre la lecture après ce contrat BAL (curseur journalisé par l'import, ou ObjectId.createFromTime pour les plus récents)"
  )
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("hydrate:contrats-deca-raw"));

program
  .command("deca:flechage")
  .description("Flèche les contrats DECA des CFA ouverts vers leur établissement de formation")
  .option("--dry-run", "Bilan sans écriture", false)
  .option(
    "--organisme <siret>",
    "Restreint au responsable ou au lieu de ce SIRET ; responsable visé par --annuler et --refaire"
  )
  .option("--simuler-flag <sirets...>", "Traite ces SIRET comme activés DECA")
  .option("--annuler", "Rend durablement au responsable de --organisme ses contrats fléchés", false)
  .option("--refaire", "Rend les contrats fléchés à leur responsable pour que le job recalcule leur cible", false)
  .option("--cible <siret>", "Avec --refaire : les contrats fléchés vers cet organisme")
  .action((options: Record<string, unknown>) =>
    createJobAction("deca:flechage")({ ...options, queued: options.dryRun !== true })
  );

program
  .command("demandes-activation:flechables")
  .description("Calcule les contrats DECA que l'activation rattacherait aux établissements des demandes d'activation")
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("demandes-activation:flechables"));

program
  .command("hydrate:effectifs:update_computed_statut")
  .description("Manually trigger the update of the computed")
  .option("--id <string>", "Id de l'organisme", (organismeId) => organismeId, null)
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("hydrate:effectifs:update_computed_statut"));

program
  .command("hydrate:effectifs:update_all_computed_statut")
  .description(
    "Recalcule _computed.statut sur tous les effectifs (sans filtre updated_at). Optionnel : --id pour cibler un organisme."
  )
  .option("--id <string>", "Id de l'organisme", (organismeId) => organismeId, null)
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("hydrate:effectifs:update_all_computed_statut"));

program
  .command("organismes:revoke-stale-api-keys")
  .description("Révoque les clés API des organismes inactifs depuis plus de X mois (défaut 12)")
  .option("--dry-run", "Affiche le nombre de clés à révoquer sans écrire", false)
  .option("-l, --limit <number>", "Limite le nombre de révocations", (n) => parseInt(n, 10))
  .option("--months <number>", "Seuil d'inactivité en mois", (n) => parseInt(n, 10), 12)
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("organismes:revoke-stale-api-keys"));

program
  .command("tmp:whatsapp:send-injoignables")
  .description("Envoyer un WhatsApp aux effectifs injoignables (rupture < 3 mois, CONTACTE_SANS_RETOUR < 1 mois)")
  .option("--dry-run", "Affiche le nombre d'effectifs éligibles sans envoyer", false)
  .option("-l, --limit <number>", "Limite le nombre d'envois", (value) => parseInt(value))
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("tmp:whatsapp:send-injoignables"));

program
  .command("tmp:whatsapp:send-prequalif")
  .description("Envoyer un WhatsApp préqualif aux contacts opportuns.")
  .option("--dry-run", "Affiche le nombre d'effectifs éligibles sans envoyer", false)
  .option("-l, --limit <number>", "Limite le nombre d'envois", (value) => parseInt(value))
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("tmp:whatsapp:send-prequalif"));

program
  .command("tmp:migrate:autre-situations")
  .description("Migre les situations AUTRE legacy vers les nouveaux buckets à partir d'un CSV")
  .requiredOption("--csv-path <path>", "Chemin du CSV (colonnes _id, nouveau_motif, ...)")
  .option("--dry-run", "Simulation sans écriture", false)
  .option("-q, --queued", "Run job asynchronously", false)
  .action((options) => {
    const baseDir = process.env.INIT_CWD || process.cwd();
    const csvPath = path.resolve(baseDir, options.csvPath);
    return createJobAction("tmp:migrate:autre-situations")({ ...options, csvPath });
  });

program
  .command("tmp:migrate:ml-cloture-a-recontacter")
  .description("Clôture en injoignable les dossiers ML restés à recontacter depuis avant le 01/06/2026")
  .option("--dry-run", "Simulation sans écriture", false)
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("tmp:migrate:ml-cloture-a-recontacter"));

program
  .command("tmp:migrate:commune-apprenant")
  .description(
    "Recalcule la commune des apprenants suivis par une ML ou de l'année scolaire en cours, devinée depuis un code postal partagé entre plusieurs communes"
  )
  .option("--dry-run", "Simulation sans écriture", false)
  .option("-l, --limit <number>", "Limite le nombre d'effectifs examinés par collection", (value) => parseInt(value))
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("tmp:migrate:commune-apprenant"));

program
  .command("tmp:seed-ml-rdv-url")
  .description("Seed initial des rdv_url sur les organisations Mission Locale via un CSV (colonnes siret, rdv_url)")
  .requiredOption("--csv-path <path>", "Chemin du CSV (colonnes siret, rdv_url)")
  .option("--dry-run", "Simulation sans écriture", false)
  .option("-q, --queued", "Run job asynchronously", false)
  .action((options) => {
    const baseDir = process.env.INIT_CWD || process.cwd();
    const csvPath = path.resolve(baseDir, options.csvPath);
    return createJobAction("tmp:seed-ml-rdv-url")({ ...options, csvPath });
  });

program
  .command("sipa:vnext:seed")
  .description(
    "Seed du jeu de test SIPA de l'académie de Nancy dans le bac à sable vnext (jeu CDT du 10/09/2026 : 16 dossiers CFA + DECA 2026-2027), puis vérification de la sortie /api/vnext"
  )
  .option("--cleanup", "Supprime uniquement les effectifs de test du bac à sable (tag SIPA_TEST_NANCY_)", false)
  .option("--verify", "Rejoue uniquement l'agrégation SIPA et rapporte les écarts, sans insérer", false)
  .option("--dry-run", "Simulation d'insertion sans écriture", false)
  .option(
    "--maj",
    "Applique la mise à jour de fin de test (CDT09 contrat déclaré, CDT10 contrat signé, CDT13 rompu) ; avec --verify, vérifie l'état après mise à jour",
    false
  )
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("sipa:vnext:seed"));

program
  .command("sipa:vnext:seed-volume")
  .description(
    "Volume fictif SIPA vnext par département, en élèves visibles dans la réponse : purge puis régénère la rentrée demandée des départements donnés"
  )
  .requiredOption("--departements <liste>", "codes SIPA séparés par des virgules, comme 057,014,975")
  .option("--visibles-par-departement <n>", "élèves visibles dans la réponse SIPA, par département")
  .option("--rentree <AAAA>", "année de la rentrée, fenêtre de juin à mai")
  .option("--dry-run", "Simulation sans écriture", false)
  .option("--cleanup", "Supprime le volume des départements donnés, toutes rentrées confondues", false)
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("sipa:vnext:seed-volume"));

program
  .command("seed:recette")
  .description("Jeu de données fictif ML/CFA de recette : purge puis régénère les dossiers sur les organisations hôtes")
  .option("--dry-run", "Simulation sans écriture", false)
  .option("--uninstall", "Purge le jeu fictif et retire les flags posés sur les hôtes, sans régénérer", false)
  .option("-q, --queued", "Run job asynchronously", false)
  .action(createJobAction("seed:recette"));

program
  .command("brevo-contacts:sync")
  .description("Synchronise une liste de contacts vers Brevo (création/peuplement de la liste)")
  .requiredOption("--slug <slug>", "Slug de la liste (ex: cfa-users)")
  .option("--dry-run", "Simulation : pipeline d'agrégation et mapping exécutés, sans appel Brevo", false)
  .option("--dump <path>", "Écrit le payload complet des contacts en JSON dans un fichier")
  .option("-q, --queued", "Run job asynchronously", false)
  .action((options) => {
    const baseDir = process.env.INIT_CWD || process.cwd();
    const dumpTo = options.dump ? path.resolve(baseDir, options.dump) : undefined;
    return createJobAction("brevo-contacts:sync")({
      slug: options.slug,
      dryRun: options.dryRun,
      dumpTo,
      queued: options.queued ?? false,
    });
  });

program
  .command("brevo-contacts:sync-one")
  .description("Synchronise un seul utilisateur vers Brevo (par userId)")
  .requiredOption("--user-id <id>", "ObjectId de l'utilisateur (usersMigration._id)")
  .option("-q, --queued", "Run job asynchronously", false)
  .action((options) => {
    return createJobAction("brevo-contacts:sync-one")({
      userId: options.userId,
      queued: options.queued ?? false,
    });
  });

program
  .command("brevo-contacts:sync-one-organisation")
  .description("Synchronise le contact générique d'une organisation vers Brevo (adresse générique d'une ML)")
  .requiredOption("--organisation-id <id>", "ObjectId de l'organisation (organisations._id)")
  .option("-q, --queued", "Run job asynchronously", false)
  .action((options) => {
    return createJobAction("brevo-contacts:sync-one-organisation")({
      organisationId: options.organisationId,
      queued: options.queued ?? false,
    });
  });

program
  .command("brevo-events:track-one")
  .description("Émet un événement Brevo pour un utilisateur (par userId et clé d'événement)")
  .requiredOption("--user-id <id>", "ObjectId de l'utilisateur (usersMigration._id)")
  .option("--key <key>", "Clé de l'événement (voir registry)", "account-confirmed")
  .option("-q, --queued", "Run job asynchronously", false)
  .action((options) => {
    return createJobAction("brevo-events:track")({
      key: options.key,
      userId: options.userId,
      queued: options.queued ?? false,
    });
  });

program
  .command("jobs:list")
  .description("Affiche les jobs et crons enregistrés, groupés par domaine (horaires Europe/Paris)")
  .action(() => {
    for (const [domain, def] of Object.entries(registry)) {
      console.log(`\n[${domain}] ${Object.keys(def.jobs).length} jobs`);
      for (const name of Object.keys(def.jobs)) {
        console.log(`  ${name}`);
      }
    }
    const dailyMinute = (cronString: string) => {
      const [minute, hour] = cronString.split(" ");
      const parsed = Number(hour) * 60 + Number(minute);
      return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
    };
    const sortedCrons = Object.entries(crons).sort(
      ([nameA, a], [nameB, b]) => dailyMinute(a.cron_string) - dailyMinute(b.cron_string) || nameA.localeCompare(nameB)
    );
    console.log(`\nCrons (${sortedCrons.length}) — cron_string interprété en Europe/Paris :`);
    for (const [name, def] of sortedCrons) {
      console.log(`  ${def.cron_string.padEnd(12)} ${name}`);
    }
  });

program
  .command("job:run")
  .description("Run a job")
  .requiredOption("-n, --name <string>", "Job name")
  .option("--dry-run", "Run job in dry-run mode", false)
  .option("-q, --queued", "Run job asynchronously", false)
  .option(
    "--annee-scolaire-rentree <year>",
    "Millésime à traiter (ex: hydrate:voeux-effectifs-relations, restreint le scan à cette année)"
  )
  .action(({ name, ...options }) => {
    return createJobAction(name)(options);
  });

export async function startCLI() {
  await program.parseAsync(process.argv);
}
