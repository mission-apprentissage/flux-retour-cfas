import { ApiClient, ApiError, type IApiGetRoutes, type IApiRequest, type IApiResponse } from "api-alternance-sdk";

import parentLogger from "@/common/logger";
import { reportDependencyHealth } from "@/common/services/sentry/reportOnce";
import { apiRateLimiter } from "@/common/utils/apiUtils";

const logger = parentLogger.child({ module: "api-alternance" });

type FetchOptions = Omit<RequestInit, "body" | "method" | "headers">;
type Limiteur = <T>(appel: () => Promise<T>) => Promise<T>;

/** Recherches unitaires, appelées par dossier : seules à être gardées en mémoire et bornées dans le temps. */
const RECHERCHES_UNITAIRES = new Set<string>([
  "/certification/v1",
  "/geographie/v1/commune/search",
  "/organisme/v1/recherche",
]);

const STATUTS_PASSAGERS = new Set([429, 502, 503, 504]);
/** Échecs réseau immédiats : un nouvel essai coûte peu. */
const CODES_RESEAU_RAPIDES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ECONNABORTED",
  "EPIPE",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ENOTFOUND",
  "EAI_AGAIN",
  "UND_ERR_SOCKET",
  "UND_ERR_CLOSED",
]);
/** Échecs après une longue attente : les retenter multiplierait l'attente de l'appelant. */
const CODES_RESEAU_LENTS = new Set([
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
  "ETIMEDOUT",
]);

const DELAIS_ENTRE_ESSAIS_MS = [1_000, 4_000];
const ESSAIS_MAX = 3;
const RETRY_AFTER_MAX_MS = 10_000;
const DELAI_RECHERCHE_MS = 30_000;
const ECHECS_AVANT_OUVERTURE = 5;
const OUVERTURE_MS = 15_000;
const ESSAI_SANS_REPONSE_MS = 30_000;
const RALENTI_MS = 10 * 60_000;
const MEMOIRE_ENTREES_MAX = 10_000;
const MEMOIRE_CARACTERES_MAX = 25_000_000;
const MEMOIRE_DUREE_MS = 60 * 60_000;
const CLE_SANTE = "api-alternance:disjoncteur";
const CLE_LIMITE_DE_DEBIT = "api-alternance:limite-de-debit";

export class ApiAlternanceIndisponibleError extends Error {
  readonly statut: number | null;

  constructor(message: string, options: { cause?: unknown; statut?: number | null } = {}) {
    super(message, { cause: options.cause });
    this.name = "ApiAlternanceIndisponibleError";
    this.statut = options.statut ?? null;
  }
}

export function estApiAlternanceIndisponible(error: unknown): error is ApiAlternanceIndisponibleError {
  for (let courant = error, profondeur = 0; courant && profondeur < 5; profondeur++) {
    if (courant instanceof ApiAlternanceIndisponibleError) return true;
    courant = (courant as { cause?: unknown }).cause;
  }
  return false;
}

export function estLimiteDeDebit(error: unknown): boolean {
  if (error instanceof ApiAlternanceIndisponibleError) return error.statut === 429;
  return error instanceof ApiError && error.context.statusCode === 429;
}

/** Erreur venue d'api-alternance ou du réseau qui y mène, par opposition à un défaut de notre code. */
export function estErreurApiAlternance(error: unknown): boolean {
  for (let courant = error, profondeur = 0; courant && profondeur < 5; profondeur++) {
    if (courant instanceof ApiAlternanceIndisponibleError) return true;
    if ((courant as { name?: unknown }).name === "ApiParseError") return true;
    if (qualifier(courant, 0).nature !== "neutre") return true;
    courant = (courant as { cause?: unknown }).cause;
  }
  return false;
}

/**
 * - reponse : api-alternance a répondu, même par un refus ;
 * - indisponible : échec compté par le disjoncteur, tenté jusqu'à `essaisMax` fois ;
 * - neutre : erreur étrangère à api-alternance, sans effet sur le disjoncteur.
 */
type Qualification =
  | { nature: "reponse" | "neutre" }
  | { nature: "indisponible"; essaisMax: number; statut: number | null; retryAfterMs: number | null };

function lireRetryAfter(valeur: string | undefined, maintenant: number): number | null {
  if (!valeur) return null;
  const secondes = Number(valeur);
  const ms = Number.isFinite(secondes) ? secondes * 1000 : Date.parse(valeur) - maintenant;
  return Number.isFinite(ms) && ms > 0 ? Math.min(ms, RETRY_AFTER_MAX_MS) : null;
}

function qualifier(error: unknown, maintenant: number): Qualification {
  if (error instanceof ApiError) {
    const statut = error.context.statusCode;
    if (!STATUTS_PASSAGERS.has(statut)) return { nature: "reponse" };
    const retryAfter = (error.context.responseHeaders as Record<string, string> | undefined)?.["retry-after"];
    return {
      nature: "indisponible",
      essaisMax: ESSAIS_MAX,
      statut,
      retryAfterMs: lireRetryAfter(retryAfter, maintenant),
    };
  }
  if ((error as { name?: unknown } | null)?.name === "TimeoutError") {
    return { nature: "indisponible", essaisMax: 1, statut: null, retryAfterMs: null };
  }
  const code = (error as { cause?: { code?: unknown } } | null)?.cause?.code;
  if (error instanceof TypeError && typeof code === "string") {
    if (CODES_RESEAU_RAPIDES.has(code)) {
      return { nature: "indisponible", essaisMax: ESSAIS_MAX, statut: null, retryAfterMs: null };
    }
    if (CODES_RESEAU_LENTS.has(code)) return { nature: "indisponible", essaisMax: 1, statut: null, retryAfterMs: null };
  }
  return { nature: "neutre" };
}

function cleStable(valeur: unknown): string {
  if (Array.isArray(valeur)) return `[${valeur.map(cleStable).join(",")}]`;
  if (valeur && typeof valeur === "object" && !(valeur instanceof Date)) {
    const objet = valeur as Record<string, unknown>;
    return `{${Object.keys(objet)
      .sort()
      .filter((cle) => objet[cle] !== undefined)
      .map((cle) => `${JSON.stringify(cle)}:${cleStable(objet[cle])}`)
      .join(",")}}`;
  }
  return JSON.stringify(valeur) ?? "null";
}

class Memoire {
  private entrees = new Map<string, { texte: string; expireA: number }>();
  private caracteres = 0;

  lire(cle: string, maintenant: number): string | null {
    const entree = this.entrees.get(cle);
    if (!entree) return null;
    this.entrees.delete(cle);
    if (entree.expireA <= maintenant) {
      this.caracteres -= entree.texte.length;
      return null;
    }
    this.entrees.set(cle, entree);
    return entree.texte;
  }

  ecrire(cle: string, texte: string, maintenant: number): void {
    const ancienne = this.entrees.get(cle);
    if (ancienne) {
      this.entrees.delete(cle);
      this.caracteres -= ancienne.texte.length;
    }
    if (texte.length > MEMOIRE_CARACTERES_MAX) return;
    this.entrees.set(cle, { texte, expireA: maintenant + MEMOIRE_DUREE_MS });
    this.caracteres += texte.length;
    for (const [plusAncienne, entree] of this.entrees) {
      if (this.entrees.size <= MEMOIRE_ENTREES_MAX && this.caracteres <= MEMOIRE_CARACTERES_MAX) break;
      this.entrees.delete(plusAncienne);
      this.caracteres -= entree.texte.length;
    }
  }

  vider(): void {
    this.entrees.clear();
    this.caracteres = 0;
  }
}

/** `statut` : celui de l'échec qui a ouvert le disjoncteur, repris par les appels non tentés. */
type Disjoncteur =
  | { etat: "ferme"; echecs: number }
  | { etat: "ouvert"; jusqua: number; statut: number | null }
  | { etat: "essai"; depuis: number; statut: number | null };

type Signal = { promesse: Promise<void>; emettre: () => void };

function creerSignal(): Signal {
  let emettre: () => void = () => {};
  const promesse = new Promise<void>((resolve) => (emettre = resolve));
  return { promesse, emettre };
}

export type ApiAlternanceClientOptions = {
  endpoint: string;
  key: string;
  /** Requêtes par seconde pour ce processus, appliquées seulement après un refus pour limite de débit (429). */
  debit: number;
  limiteur?: Limiteur;
  attendre?: (ms: number) => Promise<void>;
  maintenant?: () => number;
  aleatoire?: () => number;
};

/**
 * Toutes les lectures du SDK passent par `get` : on y regroupe les requêtes identiques en cours,
 * on garde les recherches unitaires en mémoire, on retente les échecs passagers, on plafonne le débit
 * après un refus pour limite de débit et on coupe les appels quand api-alternance est indisponible.
 */
export class ApiAlternanceClient extends ApiClient {
  private readonly enCours = new Map<string, Promise<{ donnees: unknown; texte: () => string }>>();
  private readonly memoire = new Memoire();
  private readonly debit: number;
  private readonly limiteur: Limiteur;
  private readonly attendre: (ms: number) => Promise<void>;
  private readonly maintenant: () => number;
  private readonly aleatoire: () => number;
  private disjoncteur: Disjoncteur = { etat: "ferme", echecs: 0 };
  private ralentiJusqua: number | null = null;
  private attenteMaxMs = 0;
  private panneDepuis: number | null = null;
  private changementDEtat = creerSignal();

  constructor({ endpoint, key, debit, limiteur, attendre, maintenant, aleatoire }: ApiAlternanceClientOptions) {
    super({ endpoint, key });
    this.debit = debit;
    const limiteurParDefaut = apiRateLimiter("api-alternance", {
      nbRequests: debit,
      durationInSeconds: 1,
      maxQueueSize: 5_000,
      timeout: 10 * 60_000,
    });
    this.limiteur = limiteur ?? ((appel) => limiteurParDefaut(appel));
    this.attendre = attendre ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.maintenant = maintenant ?? Date.now;
    this.aleatoire = aleatoire ?? Math.random;
  }

  get disjoncteurOuvert(): boolean {
    return this.disjoncteur.etat !== "ferme";
  }

  /**
   * Pour les processus de traitement (file d'ingestion, jobs) : pendant une panne, un appel attend le retour
   * d'api-alternance au lieu d'échouer, pour ne pas écrire de donnée incomplète. Passé `ms` depuis le début
   * de la panne, les appels échouent de nouveau sans attendre. 0, la valeur par défaut, n'attend jamais.
   */
  attendreLesPannes(ms: number): void {
    this.attenteMaxMs = ms;
  }

  /** Appel direct, sans mémoire, nouvel essai ni disjoncteur : api-alternance répond-elle en ce moment ? */
  async repond(): Promise<boolean> {
    try {
      await super.get("/healthcheck", {}, { signal: AbortSignal.timeout(10_000) });
      return true;
    } catch (error) {
      // Même lecture que la file : seule une erreur qui la ferait attendre signifie « ne répond pas ».
      return qualifier(error, this.maintenant()).nature !== "indisponible";
    }
  }

  reinitialiser(): void {
    this.enCours.clear();
    this.memoire.vider();
    this.disjoncteur = { etat: "ferme", echecs: 0 };
    this.ralentiJusqua = null;
    this.panneDepuis = null;
    this.signalerChangementDEtat();
  }

  override async get<P extends keyof IApiGetRoutes, S extends IApiGetRoutes[P] = IApiGetRoutes[P]>(
    path: P,
    options: IApiRequest<S>,
    rawOptions?: FetchOptions
  ): Promise<IApiResponse<S>> {
    const { params, querystring } = options as { params?: unknown; querystring?: unknown };
    const cle = `${String(path)}${cleStable({ params, querystring })}`;
    const memorisable = RECHERCHES_UNITAIRES.has(String(path));

    if (memorisable) {
      const texte = this.memoire.lire(cle, this.maintenant());
      if (texte !== null) return JSON.parse(texte);
    }

    const partage = this.enCours.get(cle);
    if (partage) return JSON.parse((await partage).texte());

    const appel = this.executer(
      () => super.get<P, S>(path, options, this.avecDelai(memorisable, rawOptions)),
      String(path)
    )
      .then((donnees) => {
        let texte: string | null = null;
        const resultat = { donnees, texte: () => (texte ??= JSON.stringify(donnees)) };
        if (memorisable) this.memoire.ecrire(cle, resultat.texte(), this.maintenant());
        return resultat;
      })
      .finally(() => this.enCours.delete(cle));
    this.enCours.set(cle, appel);

    return (await appel).donnees as IApiResponse<S>;
  }

  private avecDelai(memorisable: boolean, rawOptions?: FetchOptions): FetchOptions | undefined {
    if (!memorisable || rawOptions?.signal) return rawOptions;
    return { ...rawOptions, signal: AbortSignal.timeout(DELAI_RECHERCHE_MS) };
  }

  private async executer<T>(requete: () => Promise<T>, chemin: string): Promise<T> {
    let estEssai = await this.autoriserAppel(chemin);
    let series = 1;

    for (let essai = 1; ; essai++) {
      await this.attendreSonTour();
      try {
        const resultat = await requete();
        this.enregistrerReponse();
        return resultat;
      } catch (error) {
        const qualification = qualifier(error, this.maintenant());
        if (qualification.nature === "reponse") this.enregistrerReponse();
        if (qualification.nature !== "indisponible") throw error;
        if (qualification.statut === 429) this.ralentir(error);
        if (estEssai || essai >= qualification.essaisMax) {
          this.enregistrerIndisponibilite(error, qualification.statut, estEssai);
          if (this.peutAttendre()) {
            estEssai = await this.autoriserAppel(chemin);
            essai = 0;
            series = 1;
            continue;
          }
          // Quand l'attente est permise, un échec isolé ne suffit pas à abandonner : de nouvelles séries
          // d'essais confirment la panne, qui ouvre alors le disjoncteur et met l'appel en attente.
          if (this.attenteMaxMs > 0 && !this.disjoncteurOuvert && series < ECHECS_AVANT_OUVERTURE) {
            series++;
            essai = 0;
            continue;
          }
          throw new ApiAlternanceIndisponibleError(`api-alternance indisponible (${chemin})`, {
            cause: error,
            statut: qualification.statut,
          });
        }
        const delai = DELAIS_ENTRE_ESSAIS_MS[essai - 1] * (1 + this.aleatoire() / 4);
        const attente = Math.max(delai, qualification.retryAfterMs ?? 0);
        logger.warn(
          { chemin, essai, statut: qualification.statut, attenteMs: Math.round(attente), err: error },
          "api-alternance : nouvel essai après un échec passager"
        );
        await this.attendre(attente);
      }
    }
  }

  /** Sans refus pour limite de débit dans les 10 dernières minutes, aucun appel n'attend. */
  private async attendreSonTour(): Promise<void> {
    if (this.ralentiJusqua === null) return;
    if (this.maintenant() >= this.ralentiJusqua) {
      this.ralentiJusqua = null;
      logger.info("api-alternance : plus de refus pour limite de débit, fin du débit plafonné");
      reportDependencyHealth(CLE_LIMITE_DE_DEBIT, true);
      return;
    }
    try {
      await this.limiteur(async () => undefined);
    } catch (error) {
      // File d'attente de ce processus pleine ou trop longue : saturation locale, pas une panne d'api-alternance.
      throw new Error("api-alternance : file d'attente locale saturée", { cause: error });
    }
  }

  private ralentir(error: unknown): void {
    if (this.ralentiJusqua === null) {
      logger.warn({ debit: this.debit }, "api-alternance limite notre débit : débit plafonné pendant 10 min");
    }
    this.ralentiJusqua = this.maintenant() + RALENTI_MS;
    reportDependencyHealth(CLE_LIMITE_DE_DEBIT, false, error, {
      tier: "jour",
      errorKind: "rate-limit",
      upstream: "api-alternance",
    });
  }

  private peutAttendre(): boolean {
    return this.panneDepuis !== null && this.maintenant() - this.panneDepuis < this.attenteMaxMs;
  }

  /**
   * Disjoncteur ouvert : l'appel devient l'essai si son heure est venue ; sinon il attend la reprise quand
   * l'attente est permise, ou échoue sans être tenté.
   * @returns true si cet appel est l'essai qui décide de refermer le disjoncteur.
   */
  private async autoriserAppel(chemin: string): Promise<boolean> {
    for (;;) {
      const disjoncteur = this.disjoncteur;
      if (disjoncteur.etat === "ferme") return false;
      const maintenant = this.maintenant();
      const avantEssai =
        disjoncteur.etat === "ouvert"
          ? disjoncteur.jusqua - maintenant
          : disjoncteur.depuis + ESSAI_SANS_REPONSE_MS - maintenant;
      if (avantEssai <= 0) {
        this.disjoncteur = { etat: "essai", depuis: maintenant, statut: disjoncteur.statut };
        return true;
      }
      if (!this.peutAttendre()) {
        throw new ApiAlternanceIndisponibleError(`api-alternance indisponible, appel non tenté (${chemin})`, {
          statut: disjoncteur.statut,
        });
      }
      await Promise.race([this.attendre(avantEssai), this.changementDEtat.promesse]);
    }
  }

  private signalerChangementDEtat(): void {
    this.changementDEtat.emettre();
    this.changementDEtat = creerSignal();
  }

  private enregistrerReponse(): void {
    if (this.disjoncteur.etat === "ferme") {
      this.disjoncteur.echecs = 0;
      return;
    }
    logger.info("api-alternance répond de nouveau : disjoncteur refermé");
    this.disjoncteur = { etat: "ferme", echecs: 0 };
    this.panneDepuis = null;
    this.signalerChangementDEtat();
    reportDependencyHealth(CLE_SANTE, true);
  }

  private enregistrerIndisponibilite(error: unknown, statut: number | null, estEssai: boolean): void {
    const disjoncteur = this.disjoncteur;
    // Un appel lancé avant l'ouverture ne prolonge pas la coupure : seul l'appel d'essai en décide.
    if (disjoncteur.etat === "ouvert" || (disjoncteur.etat === "essai" && !estEssai)) return;
    if (disjoncteur.etat === "ferme") {
      disjoncteur.echecs++;
      if (disjoncteur.echecs < ECHECS_AVANT_OUVERTURE) return;
      logger.error({ err: error }, "api-alternance indisponible : disjoncteur ouvert");
      this.panneDepuis = this.maintenant();
    }
    this.disjoncteur = { etat: "ouvert", jusqua: this.maintenant() + OUVERTURE_MS, statut };
    this.signalerChangementDEtat();
    reportDependencyHealth(CLE_SANTE, false, error, {
      tier: "jour",
      errorKind: statut === 429 ? "rate-limit" : "upstream",
      upstream: "api-alternance",
    });
  }
}
