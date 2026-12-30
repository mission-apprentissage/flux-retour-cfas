import * as Boom from "@hapi/boom";
import express from "express";
import { Netmask } from "netmask";
import { RateLimiterMemory, RateLimiterMongo, RateLimiterRes } from "rate-limiter-flexible";

import logger from "@/common/logger";
import { getDatabase, getMongodbClient } from "@/common/mongodb";
import { empreinteEmail } from "@/common/utils/cryptoUtils";
import config from "@/config";

const RATE_LIMIT_COLLECTION = "rateLimits";
const SENTRY_SAMPLE_RATE = 0.1;

const PRIVATE_CIDRS = ["127.0.0.0/8", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"].map((c) => new Netmask(c));

export function isPrivateIp(ip: string | undefined): boolean {
  if (!ip) return false;
  const normalized = ip.startsWith("::ffff:") ? ip.slice(7) : ip;
  if (normalized === "::1") return true;
  try {
    return PRIVATE_CIDRS.some((block) => block.contains(normalized));
  } catch {
    return false;
  }
}

const CHEMIN_AVEC_JETON = /^(\/api\/v1\/invitations|\/api\/emails)\/[^/]+/;

function routeSansJeton(url: string): string {
  return url.split("?")[0].replace(CHEMIN_AVEC_JETON, "$1/:token");
}

const SKIP_PATHS = new Set(["/api", "/api/healthcheck"]);

function shouldSkip(req: express.Request): boolean {
  if (req.method === "OPTIONS") return true;
  if (SKIP_PATHS.has(req.path)) return true;
  return false;
}

type TierConfig = { points: number; duration: number; enforce: boolean };

type Store = "mongo" | "memory";

interface BuildOpts {
  tier: string;
  store: Store;
  config: TierConfig;
  getKey: (req: express.Request, res: express.Response) => string | undefined;
  masquerCle?: (key: string) => string;
}

function createMongoLimiter(keyPrefix: string, opts: TierConfig): RateLimiterMongo {
  return new RateLimiterMongo({
    storeClient: getMongodbClient(),
    dbName: getDatabase().databaseName,
    tableName: RATE_LIMIT_COLLECTION,
    keyPrefix,
    points: opts.points,
    duration: opts.duration,
    inMemoryBlockOnConsumed: opts.points,
    insuranceLimiter: new RateLimiterMemory({
      keyPrefix: `${keyPrefix}_ins`,
      points: opts.points,
      duration: opts.duration,
    }),
  });
}

function createMemoryLimiter(keyPrefix: string, opts: TierConfig): RateLimiterMemory {
  return new RateLimiterMemory({
    keyPrefix,
    points: opts.points,
    duration: opts.duration,
  });
}

type LimiterLike = RateLimiterMemory | RateLimiterMongo;
const limiterCache = new Map<string, LimiterLike>();

function getLimiter(tier: string, store: Store, opts: TierConfig): LimiterLike {
  const cached = limiterCache.get(tier);
  if (cached) return cached;
  const built = store === "mongo" ? createMongoLimiter(tier, opts) : createMemoryLimiter(tier, opts);
  limiterCache.set(tier, built);
  return built;
}

function tryGetLimiter(tier: string, store: Store, opts: TierConfig): LimiterLike | null {
  try {
    return getLimiter(tier, store, opts);
  } catch (err) {
    logger.warn({ tier, err: (err as Error).message }, "[rate-limit] limiter init deferred");
    return null;
  }
}

function setRateLimitInfoHeaders(res: express.Response, opts: TierConfig, result: RateLimiterRes) {
  const resetSec = Math.ceil(result.msBeforeNext / 1000);
  res.setHeader("RateLimit-Limit", String(opts.points));
  res.setHeader("RateLimit-Remaining", String(Math.max(result.remainingPoints, 0)));
  res.setHeader("RateLimit-Reset", String(resetSec));
  res.setHeader("RateLimit-Policy", `${opts.points};w=${opts.duration}`);
}

function setRetryAfterHeader(res: express.Response, result: RateLimiterRes) {
  res.setHeader("Retry-After", String(Math.ceil(result.msBeforeNext / 1000)));
}

function build({ tier, store, config: tierConfig, getKey, masquerCle }: BuildOpts): express.RequestHandler {
  const isIpKeyed = getKey === byIp;
  return async function rateLimit(req, res, next) {
    if (shouldSkip(req)) return next();
    if (isIpKeyed && config.rateLimit.skipPrivateIps && isPrivateIp(req.ip)) return next();

    const key = getKey(req, res);
    if (!key) return next();

    const limiter = tryGetLimiter(tier, store, tierConfig);
    if (!limiter) return next();

    try {
      const result = await limiter.consume(key);
      setRateLimitInfoHeaders(res, tierConfig, result);
      next();
    } catch (err) {
      if (err instanceof RateLimiterRes) {
        const enforced = tierConfig.enforce && !config.rateLimit.shadow;
        const meta = {
          tier,
          key: masquerCle ? masquerCle(key) : key,
          ip: req.ip,
          userId: req.user?._id?.toString(),
          route: routeSansJeton(req.originalUrl),
          retryAfter: Math.ceil(err.msBeforeNext / 1000),
          enforced,
          would_block: true,
        };
        logger.warn(meta, "[rate-limit] blocked");

        if (Math.random() < SENTRY_SAMPLE_RATE) {
          import("@sentry/node")
            .then(({ captureMessage, withScope }) => {
              withScope((scope) => {
                scope.setTag("alert_tier", "veille");
                scope.setTag("error_kind", "rate-limit");
                scope.setTag("rate_limit_tier", tier);
                scope.setTag("enforced", String(enforced));
                scope.setFingerprint(["rate-limit", tier]);
                scope.setContext("blocage", {
                  tier,
                  userId: meta.userId,
                  route: meta.route,
                  retryAfter: meta.retryAfter,
                  enforced,
                  échantillonnage: SENTRY_SAMPLE_RATE,
                });
                captureMessage("[rate-limit] blocked", "warning");
              });
            })
            .catch(() => undefined);
        }

        if (!enforced) {
          return next();
        }
        setRateLimitInfoHeaders(res, tierConfig, err);
        setRetryAfterHeader(res, err);
        return next(Boom.tooManyRequests("Trop de requêtes, veuillez réessayer plus tard."));
      }
      logger.error({ tier, err }, "[rate-limit] consume failed, failing open");
      import("@sentry/node")
        .then(({ captureException, withScope }) => {
          withScope((scope) => {
            // Le store est en panne et on laisse passer : la protection est levée.
            scope.setTag("alert_tier", "jour");
            scope.setTag("error_kind", "db");
            scope.setTag("rate_limit_tier", tier);
            scope.setFingerprint(["rate-limit-store", tier]);
            captureException(err, { level: "error" });
          });
        })
        .catch(() => undefined);
      next();
    }
  };
}

const byIp: BuildOpts["getKey"] = (req) => req.ip || "unknown";

const byEmailLowercased: BuildOpts["getKey"] = (req) => {
  const raw = req.body?.email;
  if (typeof raw !== "string") return undefined;
  const normalized = raw.trim().toLowerCase();
  return normalized || undefined;
};

const byUserId: BuildOpts["getKey"] = (req) => {
  const id = req.user?._id;
  if (id) return id.toString();
  return req.ip || "unknown";
};

const byOrganismeSource: BuildOpts["getKey"] = (req) => {
  const id = req.user?.source_organisme_id;
  if (typeof id === "string" && id) return id;
  return req.ip || "unknown";
};

export const loginIpLimiter = build({
  tier: "loginIp",
  store: "mongo",
  config: config.rateLimit.tiers.loginIp,
  getKey: byIp,
});

export const loginEmailLimiter = build({
  tier: "loginEmail",
  store: "mongo",
  config: config.rateLimit.tiers.loginEmail,
  getKey: byEmailLowercased,
  masquerCle: empreinteEmail,
});

export const passwordResetLimiter = build({
  tier: "passwordReset",
  store: "mongo",
  config: config.rateLimit.tiers.passwordReset,
  getKey: byIp,
});

export const registerLimiter = build({
  tier: "register",
  store: "mongo",
  config: config.rateLimit.tiers.register,
  getKey: byIp,
});

export const resendEmailLimiter = build({
  tier: "resendEmail",
  store: "mongo",
  config: config.rateLimit.tiers.resendEmail,
  getKey: byIp,
});

export const activationLimiter = build({
  tier: "activation",
  store: "mongo",
  config: config.rateLimit.tiers.activation,
  getKey: byIp,
});

export const publicLimiter = build({
  tier: "public",
  store: "memory",
  config: config.rateLimit.tiers.public,
  getKey: byIp,
});

// Dashboards publics (plusieurs XHR/page, IP NAT partagée)
export const publicDashboardLimiter = build({
  tier: "publicDashboard",
  store: "memory",
  config: config.rateLimit.tiers.publicDashboard,
  getKey: byIp,
});

export const apiLimiter = build({
  tier: "api",
  store: "memory",
  config: config.rateLimit.tiers.api,
  getKey: byUserId,
});

export const heavyLimiter = build({
  tier: "heavy",
  store: "mongo",
  config: config.rateLimit.tiers.heavy,
  getKey: byUserId,
});

export const webhookLimiter = build({
  tier: "webhook",
  store: "memory",
  config: config.rateLimit.tiers.webhook,
  getKey: byIp,
});

export const referentielLimiter = build({
  tier: "referentiel",
  store: "memory",
  config: config.rateLimit.tiers.referentiel,
  getKey: byIp,
});

export const ingestionLimiter = build({
  tier: "ingestion",
  store: "memory",
  config: config.rateLimit.tiers.ingestion,
  getKey: byOrganismeSource,
});

export const ingestionAuthLimiter = build({
  tier: "ingestionAuth",
  store: "memory",
  config: config.rateLimit.tiers.ingestionAuth,
  getKey: byIp,
});

export function _resetLimitersForTests(): void {
  limiterCache.clear();
}

async function clearLimiterKey(tier: string, key: string | undefined): Promise<void> {
  if (!key) return;
  const limiter = limiterCache.get(tier);
  if (!limiter) return;
  await limiter.delete(key).catch(() => undefined);
}

export async function clearLoginCounters(email: string, ip: string | undefined): Promise<void> {
  await Promise.all([
    clearLimiterKey("loginEmail", email.trim().toLowerCase() || undefined),
    clearLimiterKey("loginIp", ip),
  ]);
}

export async function clearIngestionAuthCounter(ip: string | undefined): Promise<void> {
  await clearLimiterKey("ingestionAuth", ip || "unknown");
}
