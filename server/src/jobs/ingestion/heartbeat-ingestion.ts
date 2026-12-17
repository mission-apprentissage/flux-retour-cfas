import { apiAlternanceClient } from "@/common/apis/apiAlternance/client";
import logger from "@/common/logger";
import { effectifsQueueDb } from "@/common/model/collections";
import { reportDependencyHealth } from "@/common/services/sentry/reportOnce";
import config from "@/config";

/**
 * « Plus rien n'est ingéré » est une **absence** de signal : aucune règle
 * d'erreur ne peut la détecter, puisque rien n'échoue. Ce cron la convertit en
 * événement.
 *
 * S'il n'y a rien en attente, il n'y a rien à signaler : sans trafic la nuit, un
 * critère « rien traité depuis N minutes » alerterait à tort. Un document en
 * attente depuis plus de 30 minutes ne suffit pas non plus : le lot que les ERP
 * envoient vers 19 h met davantage à s'écouler alors que la file avance. On
 * alerte donc quand la file attend **et** n'a rien traité depuis 15 minutes, ou
 * quand le retard dépasse 3 heures.
 *
 * Pendant une panne d'api-alternance, la file attend son retour plutôt que
 * d'ingérer des dossiers incomplets : l'astreinte n'y pouvant rien, on prévient
 * de jour.
 */
const STALE_AFTER_MINUTES = 30;
const PROGRESS_WINDOW_MINUTES = 15;
const BACKLOG_MAX_MINUTES = 180;
const CLE_ATTENTE_API_ALTERNANCE = "ingestion:attente-api-alternance";
/** Au-delà, la file aurait dû repartir en mode dégradé : une panne d'api-alternance n'explique plus le retard. */
const MARGE_APRES_ATTENTE_MINUTES = 30;

/** Début de la panne vu par ce cron : premier passage où la file attendait et api-alternance ne répondait pas. */
let premiereSondeMuette: number | null = null;

async function aAvanceRecemment(): Promise<boolean> {
  const depuis = new Date(Date.now() - PROGRESS_WINDOW_MINUTES * 60_000);
  const recent = await effectifsQueueDb().findOne({ processed_at: { $gte: depuis } }, { projection: { _id: 1 } });
  return recent !== null;
}

export async function heartbeatIngestion(): Promise<number> {
  const [oldest] = await effectifsQueueDb()
    .find({ processed_at: { $exists: false } }, { projection: { created_at: 1 } })
    .sort({ created_at: 1 })
    .limit(1)
    .toArray();

  const waitingSince = oldest?.created_at ?? null;
  const waitingMinutes = waitingSince ? Math.round((Date.now() - waitingSince.getTime()) / 60_000) : 0;
  const healthy =
    waitingMinutes < STALE_AFTER_MINUTES || (waitingMinutes < BACKLOG_MAX_MINUTES && (await aAvanceRecemment()));

  const attenteMaxMinutes = config.apiAlternance.attenteMaxHeures * 60;
  const apiAlternanceMuette = !healthy && attenteMaxMinutes > 0 && !(await apiAlternanceClient.repond());
  if (!apiAlternanceMuette) premiereSondeMuette = null;
  else premiereSondeMuette ??= Date.now();
  const panneMinutes = premiereSondeMuette === null ? 0 : Math.round((Date.now() - premiereSondeMuette) / 60_000);

  if (apiAlternanceMuette && panneMinutes < attenteMaxMinutes + MARGE_APRES_ATTENTE_MINUTES) {
    logger.warn(
      { waitingMinutes, waitingSince, panneMinutes },
      "[heartbeat] l'ingestion attend le retour d'api-alternance"
    );
    reportDependencyHealth(
      CLE_ATTENTE_API_ALTERNANCE,
      false,
      new Error(
        `Le plus ancien effectif en file attend depuis ${waitingMinutes} minutes : api-alternance ne répond pas`
      ),
      { tier: "jour", errorKind: "upstream", upstream: "api-alternance" }
    );
    return 1;
  }
  reportDependencyHealth(CLE_ATTENTE_API_ALTERNANCE, true);

  if (!healthy) {
    logger.error({ waitingMinutes, waitingSince }, "[heartbeat] l'ingestion n'avance plus");
  }

  reportDependencyHealth(
    "ingestion",
    healthy,
    new Error(`Le plus ancien effectif en file attend depuis ${waitingMinutes} minutes`),
    // Les ERP transmettent dans le vide tant que la file n'avance pas.
    { tier: "oncall", errorKind: "bug" }
  );

  return healthy ? 0 : 1;
}
