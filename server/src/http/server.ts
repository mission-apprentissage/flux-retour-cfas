import fs from "fs";
import type { IncomingMessage } from "node:http";

import * as Boom from "@hapi/boom";
import * as Sentry from "@sentry/node";
import { zUai } from "api-alternance-sdk/internal";
import cookieParser from "cookie-parser";
import cors from "cors";
import express, { Application, Response } from "express";
import { ObjectId } from "mongodb";
import passport from "passport";
import { RateLimiterMemory } from "rate-limiter-flexible";
import {
  CODE_POSTAL_REGEX,
  ERREURS_TELEVERSEMENT,
  SOURCE_APPRENANT,
  TELEVERSEMENT_MAX_LIGNES,
  zEffectifArchive,
} from "shared";
import { extensions, primitivesV1 } from "shared/models/parts/zodPrimitives";
import swaggerUi from "swagger-ui-express";
import { z } from "zod";

import {
  activateUser,
  getCfaOnboardingInfo,
  login,
  register,
  registerCfa,
  registerUnknownNetwork,
  sendForgotPasswordRequest,
} from "@/common/actions/account.actions";
import { getEffectifForm, softDeleteEffectif, updateEffectifFromForm } from "@/common/actions/effectifs.actions";
import {
  getDuplicatesEffectifsForOrganismeIdWithPagination,
  supprimerDoublon,
  supprimerDoublonsEnLot,
} from "@/common/actions/effectifs.duplicates.actions";
import { effectifsFiltersTerritoireSchema } from "@/common/actions/helpers/filters";
import { journaliserImposture } from "@/common/actions/impersonation.actions";
import { getOrganismeIndicateursEffectifs } from "@/common/actions/indicateurs/indicateurs-with-deca.actions";
import { findDataFromSiret } from "@/common/actions/infoSiret.actions";
import {
  cancelInvitation,
  createOrganisation,
  getInvitationByToken,
  getOrganisationOrganisme,
  batchInviteUsersToOrganisation,
  listOrganisationMembers,
  listOrganisationPendingInvitations,
  rejectInvitation,
  rejectMembre,
  removeUserFromOrganisation,
  resendInvitationEmail,
  updateMemberRole,
  validateMembre,
} from "@/common/actions/organisations.actions";
import {
  configureOrganismeERP,
  findOrganismesBySIRET,
  findOrganismesByUAI,
  generateApiKeyForOrg,
  getOrganisationIndicateursOrganismes,
  getOrganismeByAPIKey,
  getOrganismeById,
  getPublicOrganismeByUAIAndSIRET,
  getOrganismeDetails,
  getStatOrganismes,
  listContactsOrganisme,
  listOrganisationOrganismes,
  listOrganisationOrganismesPaginated,
  listOrganismesFormateurs,
  resetConfigurationERP,
  verifyOrganismeAPIKeyToUser,
} from "@/common/actions/organismes/organismes.actions";
import {
  getDuplicatesOrganismes,
  mergeOrganismeSansUaiDansOrganismeFiable,
} from "@/common/actions/organismes/organismes.duplicates.actions";
import { searchOrganismesFormations } from "@/common/actions/organismes/organismes.formations.actions";
import { createSession, removeSession } from "@/common/actions/sessions.actions";
import { loginSipaVnext } from "@/common/actions/sipa-vnext-comptes.actions";
import { getSuiviSipaVnextEffectifs, parseSuiviVnextQuery } from "@/common/actions/sipa-vnext.actions";
import {
  getSuiviSipaEffectifs,
  isSipaConfigured,
  loginSipa,
  parseSuiviQuery,
  zSipaLoginBody,
} from "@/common/actions/sipa.actions";
import { genererModeleExcelTeleversement } from "@/common/actions/televersement/modele-excel.actions";
import { lireLignesTeleversement, verifierTeleversement } from "@/common/actions/televersement/verification.actions";
import {
  changePassword,
  getUserByEmail,
  resendConfirmationEmail,
  updateUserProfile,
} from "@/common/actions/users.actions";
import { getCfdInfo, getCommune, getRncpInfo } from "@/common/apis/apiAlternance/apiAlternance";
import { COOKIE_NAME } from "@/common/constants/cookieName";
import logger from "@/common/logger";
import { organisationsDb, organismesDb, usersMigrationDb } from "@/common/model/collections";
import { AuthContext } from "@/common/model/internal/AuthContext";
import { reportDependencyHealth } from "@/common/services/sentry/reportOnce";
import { initSentryExpress } from "@/common/services/sentry/sentry";
import { __dirname } from "@/common/utils/esmUtils";
import { responseWithCookie } from "@/common/utils/httpUtils";
import { stripEmptyFields } from "@/common/utils/miscUtils";
import { validateFullZodObjectSchema } from "@/common/utils/validationUtils";
import { SReqPostVerifyUser } from "@/common/validation/ApiERPSchema";
import { configurationERPSchema } from "@/common/validation/configurationERPSchema";
import objectIdSchema from "@/common/validation/objectIdSchema";
import { ADMIN_PASSWORD_MIN_LENGTH, zPassword } from "@/common/validation/passwordSchema";
import { registrationCfaSchema } from "@/common/validation/registrationCfaSchema";
import {
  registrationSchema,
  registrationUnknownNetworkSchema,
  zRegistration,
} from "@/common/validation/registrationSchema";
import userProfileSchema from "@/common/validation/userProfileSchema";
import config from "@/config";

import { authMiddleware, checkActivationToken, checkPasswordToken } from "./helpers/passport-handlers";
import errorMiddleware, { dependanceIndisponible } from "./middlewares/errorMiddleware";
import {
  requireAdministrator,
  requireAdminSiOrganisationAvecAdministrateurs,
  requireEffectifOrganismePermission,
  requireMissionLocale,
  requireOrganismePermission,
  returnResult,
  requireFranceTravail,
  requireIndicateursMlAccess,
  OrganismeLocals,
} from "./middlewares/helpers";
import { logMiddleware } from "./middlewares/logMiddleware";
import { proxyIpVerification } from "./middlewares/proxyIpVerification";
import {
  activationLimiter,
  apiLimiter,
  clearIngestionAuthCounter,
  clearLoginCounters,
  heavyLimiter,
  ingestionAuthLimiter,
  ingestionLimiter,
  loginEmailLimiter,
  loginIpLimiter,
  passwordResetLimiter,
  publicDashboardLimiter,
  publicLimiter,
  referentielLimiter,
  registerLimiter,
  resendEmailLimiter,
  webhookLimiter,
} from "./middlewares/rateLimit";
import { restrictReadOnlyImpersonation } from "./middlewares/readOnlyImpersonation";
import requireApiKeyAuthenticationMiddleware from "./middlewares/requireApiKeyAuthentication";
import requireBearerAuthentication from "./middlewares/requireBearerAuthentication";
import requireSipaAuthentication from "./middlewares/requireSipaAuthentication";
import requireSipaVnextAuthentication from "./middlewares/requireSipaVnextAuthentication";
import validateRequestMiddleware from "./middlewares/validateRequestMiddleware";
import { openApiFilePath } from "./open-api-path";
import affelnetRoutesAdmin from "./routes/admin.routes/affelnet.routes";
import brevoContactsRoutesAdmin from "./routes/admin.routes/brevo-contacts.routes";
import collaborationsAdmin from "./routes/admin.routes/collaborations.routes";
import demandesActivationAdmin from "./routes/admin.routes/demandes-activation.routes";
import effectifsAdmin from "./routes/admin.routes/effectifs.routes";
import erpsRoutesAdmin from "./routes/admin.routes/erps.routes";
import invitationsAdmin from "./routes/admin.routes/invitations.routes";
import missionLocaleRoutesAdmin from "./routes/admin.routes/mission-locale.routes";
import opcosRoutesAdmin from "./routes/admin.routes/opcos.routes";
import organismesAdmin from "./routes/admin.routes/organismes.routes";
import reseauxAdmin from "./routes/admin.routes/reseaux.routes";
import transmissionRoutesAdmin from "./routes/admin.routes/transmissions.routes";
import usersAdmin from "./routes/admin.routes/users.routes";
import emails from "./routes/emails.routes";
import connexionInfoRouter from "./routes/onboarding.routes/connexion-info.route";
import franceTravailAuthentRoutes from "./routes/organisations.routes/france-travail/france-travail.routes";
import indicateursMlRoutes from "./routes/organisations.routes/indicateurs-ml/indicateurs-ml.routes";
import missionLocaleAuthentRoutes from "./routes/organisations.routes/mission-locale/mission-locale.routes";
import cfaOrganismeRoutes from "./routes/organismes.routes/cfa.routes";
import effectifsOrganismeRoutes from "./routes/organismes.routes/effectifs.routes";
import missionLocaleOrganismeRoutes from "./routes/organismes.routes/mission-locale.routes";
import franceTravailPublicRoutes from "./routes/public.routes/france-travail.routes";
import missionLocalePublicRoutes from "./routes/public.routes/mission-locale.routes";
import getAllReseauxRoutes from "./routes/public.routes/reseaux.routes";
import redirectRoutes from "./routes/redirect.routes";
import affelnetRoutes from "./routes/specific.routes/affelnet.routes";
import dossierApprenantRouter from "./routes/specific.routes/dossiers-apprenants.routes";
import erpRoutes from "./routes/specific.routes/erps.routes";
import organismesRouter from "./routes/specific.routes/organismes.routes";
import transmissionRoutes from "./routes/specific.routes/transmission.routes";
import brevoWhatsappWebhook from "./routes/webhooks.routes/brevo-whatsapp.routes";

const openapiSpecs = JSON.parse(fs.readFileSync(openApiFilePath, "utf8"));

// Limiteurs SIPA inline : sémantique dédiée non couverte par les tiers unifiés
// (reward sur login réussi, garde-fou anti-DoS large sur /suivi). Cf. CLAUDE.md.
export const sipaLoginRateLimiter = new RateLimiterMemory({
  keyPrefix: "sipa_login",
  points: 20,
  duration: 15 * 60,
});

async function sipaLoginRateLimitMiddleware(req: express.Request, res: express.Response, next: express.NextFunction) {
  try {
    await sipaLoginRateLimiter.consume(req.ip || "unknown");
    next();
  } catch {
    next(Boom.tooManyRequests("Trop de tentatives, réessayez plus tard"));
  }
}

const sipaSuiviRateLimiter = new RateLimiterMemory({
  keyPrefix: "sipa_suivi",
  points: 2000,
  duration: 60,
});

async function sipaSuiviRateLimitMiddleware(req: express.Request, res: express.Response, next: express.NextFunction) {
  try {
    await sipaSuiviRateLimiter.consume(req.ip || "unknown");
    next();
  } catch {
    next(Boom.tooManyRequests("Trop de requêtes, réessayez plus tard"));
  }
}

export const sipaVnextLoginRateLimiter = new RateLimiterMemory({
  keyPrefix: "sipa_vnext_login",
  points: 20,
  duration: 15 * 60,
});

async function sipaVnextLoginRateLimitMiddleware(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  try {
    await sipaVnextLoginRateLimiter.consume(req.ip || "unknown");
    next();
  } catch {
    next(Boom.tooManyRequests("Trop de tentatives, réessayez plus tard"));
  }
}

const sipaVnextSuiviRateLimiter = new RateLimiterMemory({
  keyPrefix: "sipa_vnext_suivi",
  points: 2000,
  duration: 60,
});

async function sipaVnextSuiviRateLimitMiddleware(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  try {
    await sipaVnextSuiviRateLimiter.consume(req.ip || "unknown");
    next();
  } catch {
    next(Boom.tooManyRequests("Trop de requêtes, réessayez plus tard"));
  }
}

/**
 * Create the express app
 */
export default async function createServer(): Promise<Application> {
  const app = express();

  // Express 5 : le parseur de query par défaut est passé de "extended" à "simple".
  // On force "extended" (qs) car l'UI envoie des paramètres tableau en bracket-notation
  // (ex. téléchargements mission-locale), qui doivent se parser en tableaux côté serveur.
  app.set("query parser", "extended");
  app.set("trust proxy", config.trustProxy);

  // Configure Sentry
  initSentryExpress(app);

  if (config.env !== "test") {
    // RequestHandler creates a separate execution context using domains, so that every
    // transaction/span/breadcrumb is attached to its own Hub instance
    app.use(Sentry.Handlers.requestHandler());
    // TracingHandler creates a trace for every incoming request
    app.use(Sentry.Handlers.tracingHandler());
  }

  if (config.env === "local" || config.env === "test") {
    app.use(
      cors({
        credentials: true,
        origin: config.publicUrl,
        exposedHeaders: [
          "Retry-After",
          "RateLimit-Limit",
          "RateLimit-Remaining",
          "RateLimit-Reset",
          "RateLimit-Policy",
        ],
      })
    );
  }

  app.use(
    express.json({
      limit: config.bodyParserLimit,
      verify: (req: IncomingMessage & { rawBody?: Buffer }, _res, buf) => {
        // Conserver le body brut pour la vérification HMAC des webhooks
        req.rawBody = buf;
      },
    })
  );
  app.use(logMiddleware);
  app.use(cookieParser());
  app.use(passport.initialize());
  app.use(proxyIpVerification());

  if (!isSipaConfigured) {
    logger.warn("Auth SIPA non configurée (MNA_TDB_AUTH_SIPA_JWT_SECRET absente)");
  }

  setupRoutes(app);

  // Seul décideur de capture : le handler Sentry s'exécutait avant la normalisation
  // et traitait donc toute erreur sans statut comme une 500.
  app.use(errorMiddleware());

  return app;
}

/** Le signalement Sentry ne capture qu'à la transition : la sonde passe toutes les 10 s. */
async function isMongodbHealthy(): Promise<boolean> {
  let healthy = false;
  let cause: unknown;
  try {
    await usersMigrationDb().findOne({});
    healthy = true;
  } catch (err) {
    cause = err;
    logger.error({ err }, "healthcheck failed");
  }
  reportDependencyHealth("mongodb", healthy, cause);
  return healthy;
}

function setupRoutes(app: Application) {
  /********************************
   * Anonymous routes             *
   ********************************/
  app
    .get(
      "/api",
      returnResult(async () => {
        return {
          name: "TDB Apprentissage API",
          version: config.version,
          env: config.env,
        };
      })
    )
    .get("/api/v1/televersement/modele-excel", publicLimiter, async (_req, res) => {
      const modele = await genererModeleExcelTeleversement();
      res.attachment("modele-import-effectifs.xlsx");
      res.contentType("xlsx");
      res.set("Cache-Control", "public, max-age=3600");
      res.send(modele);
    })
    // Readiness : « les dépendances répondent-elles ? ». Renvoie 503 si Mongo est
    // injoignable, et n'est lue que par la supervision. Docker ne doit pas s'y fier :
    // redémarrer l'API ne répare pas Mongo, et une base brièvement absente pendant un
    // déploiement tuerait les deux réplicas au pire moment.
    .get("/api/healthcheck/readiness", async (_req, res) => {
      const mongodbHealthy = await isMongodbHealthy();
      res
        .status(mongodbHealthy ? 200 : 503)
        .json({ name: "TDB Apprentissage API", healthcheck: { mongodb: mongodbHealthy } });
    })
    // Liveness : « le process répond-il ? ». Reste en 200 quoi qu'il arrive, c'est la
    // sonde de Docker — un redémarrage est la bonne réponse à un process figé.
    .get(
      "/api/healthcheck",
      returnResult(async () => {
        return {
          name: "TDB Apprentissage API",
          version: config.version,
          env: config.env,
          healthcheck: {
            mongodb: await isMongodbHealthy(),
          },
        };
      })
    )
    .post(
      "/api/v1/organismes/search-by-siret",
      publicLimiter,
      returnResult(async (req) => {
        const { siret } = await validateFullZodObjectSchema(req.body, {
          siret: primitivesV1.etablissement_formateur.siret,
        });
        return await findOrganismesBySIRET(siret);
      })
    )
    .post(
      "/api/v1/organismes/search-by-uai",
      publicLimiter,
      returnResult(async (req) => {
        const { uai } = await validateFullZodObjectSchema(req.body, {
          uai: z.string().transform((value) => value.toUpperCase()),
        });
        return await findOrganismesByUAI(uai);
      })
    )
    .post(
      "/api/v1/organismes/get-by-uai-siret",
      publicLimiter,
      returnResult(async (req) => {
        const { uai, siret } = await validateFullZodObjectSchema(req.body, {
          uai: z.string().nullable(),
          siret: z.string(),
        });
        const organisme = await getPublicOrganismeByUAIAndSIRET(uai, siret);
        if (!organisme) {
          throw Boom.badRequest("Aucun organisme trouvé");
        }
        return organisme;
      })
    )
    .use("/api/emails", publicLimiter, emails()) // No versionning to be sure emails links are always working
    .use("/api/webhooks/brevo/whatsapp", webhookLimiter, brevoWhatsappWebhook())
    // Redirection opaque RDV — montée sous /api car seul /api est proxifié vers le backend
    // (nginx envoie tout le reste à l'UI Next). Les anciens liens /r/:token sont redirigés
    // vers /api/r/:token côté Next (next.config.mjs). Rate-limit propre (token) dans redirect.routes.
    .use("/api/r", redirectRoutes())
    .use(
      "/api/doc",
      publicLimiter,
      swaggerUi.serve,
      swaggerUi.setup(openapiSpecs, {
        customCss: ".swagger-ui .topbar { display: none }",
        customSiteTitle: "API Mission Apprentissage",
      })
    )
    .use("/api/openapi-model", publicLimiter, (req, res) => res.download(openApiFilePath))
    .post(
      "/api/v1/auth/login",
      loginIpLimiter,
      loginEmailLimiter,
      returnResult(async (req, res) => {
        const { email, password } = await validateFullZodObjectSchema(req.body, {
          email: z.string().email().toLowerCase(),
          password: z.string(),
        });
        const sessionToken = await login(email, password);
        await clearLoginCounters(email, req.ip);
        responseWithCookie(res, sessionToken);
      })
    )
    .post(
      "/api/v1/auth/logout",
      publicLimiter,
      returnResult(async (req, res) => {
        if (!req.cookies[COOKIE_NAME]) {
          throw Boom.unauthorized("invalid jwt");
        }
        await removeSession(req.cookies[COOKIE_NAME]);
        res.clearCookie(COOKIE_NAME);
      })
    )
    .post(
      "/api/v2/auth/login",
      sipaLoginRateLimitMiddleware,
      returnResult(async (req) => {
        const { username, password } = await validateFullZodObjectSchema(req.body, zSipaLoginBody.shape);
        const result = await loginSipa(username, password);
        await sipaLoginRateLimiter.reward(req.ip || "unknown");
        return result;
      })
    )
    .get(
      "/api/v2/affelnet/suivi",
      sipaSuiviRateLimitMiddleware,
      requireSipaAuthentication(),
      returnResult(async (req) => {
        return getSuiviSipaEffectifs(await parseSuiviQuery(req.query));
      })
    )
    .post(
      "/api/vnext/auth/login",
      sipaVnextLoginRateLimitMiddleware,
      returnResult(async (req) => {
        const { username, password } = await validateFullZodObjectSchema(req.body, zSipaLoginBody.shape);
        const result = await loginSipaVnext(username, password);
        await sipaVnextLoginRateLimiter.reward(req.ip || "unknown");
        return result;
      })
    )
    .get(
      "/api/vnext/affelnet/suivi",
      sipaVnextSuiviRateLimitMiddleware,
      requireSipaVnextAuthentication(),
      returnResult(async (req) => {
        return getSuiviSipaVnextEffectifs(await parseSuiviVnextQuery(req.query));
      })
    )
    .post(
      "/api/v1/auth/register",
      registerLimiter,
      returnResult(async (req) => {
        const registration = await zRegistration.parseAsync(req.body);
        registration.user.email = registration.user.email.toLowerCase();
        return await register(registration);
      })
    )
    .post(
      "/api/v1/auth/register-unknown-network",
      registerLimiter,
      returnResult(async (req) => {
        const registrationUnknownNetwork = await validateFullZodObjectSchema(
          req.body,
          registrationUnknownNetworkSchema
        );
        registrationUnknownNetwork.email = registrationUnknownNetwork.email.toLowerCase();
        await registerUnknownNetwork(registrationUnknownNetwork);
      })
    )
    .post(
      "/api/v1/auth/register-cfa",
      registerLimiter,
      returnResult(async (req) => {
        const data = await validateFullZodObjectSchema(req.body, registrationCfaSchema);
        return await registerCfa(data);
      })
    )
    .post(
      "/api/v1/auth/resend-activation-email",
      resendEmailLimiter,
      returnResult(async (req) => {
        const { email } = await validateFullZodObjectSchema(req.body, {
          email: z.string().email().toLowerCase().trim(),
        });

        const user = await getUserByEmail(email);

        if (!user || user.account_status !== "PENDING_EMAIL_VALIDATION") {
          return { sent: true, cooldown_remaining_seconds: 0 };
        }

        return await resendConfirmationEmail(user._id.toString());
      })
    )
    .get(
      "/api/v1/onboarding/cfa-info",
      publicLimiter,
      returnResult(async (req) => {
        const token = z.string().min(10).max(200).parse(req.query.token);
        return await getCfaOnboardingInfo(token);
      })
    )
    .post(
      "/api/v1/auth/activation",
      activationLimiter,
      // l'utilisateur est authentifié par JWT envoyé par email
      checkActivationToken(),
      returnResult(async (req) => {
        return await activateUser(req.user);
      })
    )
    .post(
      "/api/v1/password/forgotten-password",
      passwordResetLimiter,
      returnResult(async (req) => {
        const { email } = await validateFullZodObjectSchema(req.body, {
          email: z.string().email().toLowerCase().trim(),
        });

        await sendForgotPasswordRequest(email);
      })
    )
    .post(
      "/api/v1/password/reset-password",
      passwordResetLimiter,
      // l'utilisateur est authentifié par JWT envoyé par email
      checkPasswordToken(),
      returnResult(async (req) => {
        // TODO ISSUE! DO NOT DISPLAY PASSWORD IN SERVER LOG
        const { password } = await validateFullZodObjectSchema(req.body, {
          passwordToken: z.string(),
          password: zPassword(req.user.organisation.type === "ADMINISTRATEUR" ? ADMIN_PASSWORD_MIN_LENGTH : undefined),
        });
        await changePassword(req.user, password);
      })
    )
    .get(
      "/api/v1/invitations/:token",
      publicLimiter,
      returnResult(async (req) => {
        return await getInvitationByToken(req.params.token as string);
      })
    )
    .post(
      "/api/v1/invitations/:token/reject",
      publicLimiter,
      returnResult(async (req) => {
        await rejectInvitation(req.params.token as string);
      })
    )
    .use("/api/v1/reseaux", publicDashboardLimiter, getAllReseauxRoutes())
    .use("/api/v1/mission-locale", publicDashboardLimiter, missionLocalePublicRoutes())
    .use("/api/v1/france-travail", publicDashboardLimiter, franceTravailPublicRoutes());

  app.use(
    ["/api/v3/dossiers-apprenants"],
    ingestionAuthLimiter,
    requireBearerAuthentication(),
    async (req, res, next) => {
      try {
        const organisme = await getOrganismeByAPIKey(res.locals.token, req.query);

        req.user = {
          source: SOURCE_APPRENANT.ERP,
          source_organisme_id: organisme._id.toString(),
        } as unknown as AuthContext;

        void clearIngestionAuthCounter(req.ip);

        // Le siret et l'uai identifient l'organisme : l'_id suffit au diagnostic.
        Sentry.setUser({
          segment: "bearer",
          id: `organisme-${organisme._id.toString()}`,
        });
        next();
      } catch (err) {
        next(err);
      }
    },
    ingestionLimiter,
    dossierApprenantRouter()
  );

  /*********************************************************
   * API authentifié par clé utilisé pour le réferentiel   *
   *********************************************************/
  app.use(
    "/api/organismes",
    referentielLimiter,
    requireApiKeyAuthenticationMiddleware({
      apiKeyValue: config.organismesConsultationApiKey,
    }),
    organismesRouter()
  );

  /********************************
   * Authenticated routes         *
   ********************************/
  const authRouter = express.Router();
  authRouter
    .use(authMiddleware())
    .use(restrictReadOnlyImpersonation)
    // Rate limit global des routes authed (userId, 1000/min). `heavyLimiter` se superpose sur les routes coûteuses.
    .use(apiLimiter)
    .get(
      "/api/v1/session",
      returnResult(async (req) => {
        return req.user;
      })
    )
    .put(
      "/api/v1/profile/user",
      validateRequestMiddleware({ body: userProfileSchema().strict() }),
      returnResult(async (req) => {
        await updateUserProfile(req.user, req.body);
      })
    )
    .put(
      "/api/v1/profile/cgu/accept/:version",
      returnResult(async (req) => {
        await updateUserProfile(req.user, {
          has_accept_cgu_version: req.params.version,
        });
      })
    )
    .use("/api/v1/erps", erpRoutes());

  /********************************
   * API pour un organisme   *
   ********************************/
  authRouter.use(
    "/api/v1/organismes/:id",
    validateRequestMiddleware({ params: objectIdSchema("id") }),
    (req, res, next) => {
      res.locals.organismeId = new ObjectId(req.params.id);
      next();
    }
  );
  authRouter.use(
    "/api/v1/organismes/:id",
    express
      .Router()
      .get(
        "",
        returnResult<OrganismeLocals>(async (req, res) => {
          return await getOrganismeDetails(req.user, res.locals.organismeId);
        })
      )
      .get(
        "/indicateurs/effectifs",
        requireOrganismePermission("indicateursEffectifs"),
        returnResult<OrganismeLocals>(async (req, res) => {
          const filters = await validateFullZodObjectSchema(req.query, effectifsFiltersTerritoireSchema);
          return await getOrganismeIndicateursEffectifs(req.user, res.locals.organismeId, filters);
        })
      )
      .get(
        "/contacts",
        requireOrganismePermission("viewContacts"),
        returnResult<OrganismeLocals>(async (req, res) => {
          return await listContactsOrganisme(res.locals.organismeId);
        })
      )
      .get(
        "/organismes",
        returnResult<OrganismeLocals>(async (req, res) => {
          return await listOrganismesFormateurs(req.user, res.locals.organismeId);
        })
      )
      .get(
        "/duplicates",
        requireOrganismePermission("manageEffectifs"),
        returnResult<OrganismeLocals>(async (req, res) => {
          const page = parseInt(String(req.query.page), 10) || 1;
          const limit = parseInt(String(req.query.limit), 10) || 5;

          let duplicates = await getDuplicatesEffectifsForOrganismeIdWithPagination(
            res.locals.organismeId,
            page,
            limit
          );

          return duplicates;
        })
      )
      .delete(
        "/duplicates",
        requireOrganismePermission("manageEffectifs"),
        returnResult<OrganismeLocals>(async (req, res) => {
          return await supprimerDoublonsEnLot(res.locals.organismeId, req.user._id);
        })
      )
      .put(
        "/configure-erp",
        requireOrganismePermission("configurerModeTransmission"),
        returnResult<OrganismeLocals>(async (req, res) => {
          const conf = await validateFullZodObjectSchema(req.body, configurationERPSchema);
          await configureOrganismeERP(req.user, res.locals.organismeId, conf);
        })
      )
      .delete(
        "/configure-erp",
        requireOrganismePermission("configurerModeTransmission"),
        returnResult<OrganismeLocals>(async (req, res) => {
          await resetConfigurationERP(res.locals.organismeId);
        })
      )
      .post(
        "/verify-user",
        requireOrganismePermission("configurerModeTransmission"),
        returnResult<OrganismeLocals>(async (req, res) => {
          // POST /api/v1/organismes/:id/verify-user { siret=XXXXX, uai=YYYYY, erp=ZZZZ , api_key=TTTTT }
          const verif = await validateFullZodObjectSchema(req.body, SReqPostVerifyUser);
          await verifyOrganismeAPIKeyToUser(res.locals.organismeId, verif);
        })
      )
      .use(
        "/upload",
        requireOrganismePermission("manageEffectifs"),
        heavyLimiter,
        express
          .Router()
          .post(
            "/validate",
            returnResult<OrganismeLocals>(async (req, res) => {
              const lignes = lireLignesTeleversement(req.body);
              const verification = await verifierTeleversement(res.locals.organismeId, lignes);
              if (verification.indisponible) {
                throw dependanceIndisponible(ERREURS_TELEVERSEMENT.api_indisponible());
              }
              const { issues, warnings } = verification;
              return issues.length > 0 ? { success: false, error: { issues }, warnings } : { success: true, warnings };
            })
          )
          .use(
            // v3 is required in URL to consider the request as a v3 import
            "/import/v3",
            async (req, res: Response<unknown, OrganismeLocals>, next) => {
              const lignes = lireLignesTeleversement(req.body);
              const verification = await verifierTeleversement(res.locals.organismeId, lignes);
              if (verification.indisponible) {
                throw dependanceIndisponible(ERREURS_TELEVERSEMENT.api_indisponible());
              }
              if (verification.issues.length > 0) {
                throw Boom.badRequest(ERREURS_TELEVERSEMENT.erreurs_avant_import());
              }
              req.user.source = SOURCE_APPRENANT.FICHIER;
              req.user.source_organisme_id = String(res.locals.organismeId);
              res.locals.uploadId = new ObjectId().toString();
              next();
            },
            dossierApprenantRouter({ maximumLignes: TELEVERSEMENT_MAX_LIGNES })
          )
      )
      .use(
        "/api-key",
        requireOrganismePermission("manageEffectifs"),
        express
          .Router()
          .get(
            "/",
            returnResult<OrganismeLocals>(async (req, res) => {
              const organisme = await getOrganismeById(res.locals.organismeId);
              return { apiKey: organisme.api_key };
            })
          )
          .post(
            "/",
            returnResult<OrganismeLocals>(async (req, res) => {
              const generatedApiKey = await generateApiKeyForOrg(res.locals.organismeId);
              return { apiKey: generatedApiKey };
            })
          )
      )
      .use("/transmission", transmissionRoutes())
      .use("/effectifs", effectifsOrganismeRoutes())
      .use("/cfa", requireOrganismePermission("manageEffectifs"), cfaOrganismeRoutes())
      .use("/mission-locale", requireOrganismePermission("manageEffectifs"), missionLocaleOrganismeRoutes())
  );

  authRouter.post(
    "/api/v1/formations/search",
    returnResult(async (req) => {
      const { searchTerm } = await validateFullZodObjectSchema(req.body, {
        searchTerm: z.string().min(3),
      });
      return await searchOrganismesFormations(searchTerm);
    })
  );

  authRouter.get(
    "/api/v1/rncp/:code_rncp",
    returnResult(async (req) => {
      return await getRncpInfo(req.params.code_rncp);
    })
  );

  authRouter.get(
    "/api/v1/cfd/:cfd_code",
    returnResult(async (req) => {
      return await getCfdInfo(req.params.cfd_code);
    })
  );

  authRouter
    .post(
      "/api/v1/effectif/recherche-siret",
      returnResult(async (req) => {
        const { siret } = await validateFullZodObjectSchema(req.body, {
          siret: extensions.siret(),
        });

        return await findDataFromSiret(siret);
      })
    )
    .post(
      "/api/v1/effectif/recherche-uai",
      returnResult(async (req) => {
        const { uai } = await validateFullZodObjectSchema(req.body, {
          uai: extensions.uai(),
        });

        return stripEmptyFields({
          uai,
          error: zUai.safeParse(uai).success ? null : `L'UAI ${uai} n'est pas valide`,
        });
      })
    )
    .post(
      "/api/v1/effectif/recherche-code-postal",
      returnResult(async (req) => {
        const { codePostal } = await validateFullZodObjectSchema(req.body, {
          codePostal: z
            .string()
            .trim()
            .regex(CODE_POSTAL_REGEX, "Le code postal doit faire 5 caractères numériques exactement"),
        });
        return await getCommune({ codePostal });
      })
    )
    .get(
      "/api/v1/effectif/:id",
      requireEffectifOrganismePermission("manageEffectifs"),
      returnResult(async (req) => {
        return await getEffectifForm(new ObjectId(req.params.id));
      })
    )
    .put(
      "/api/v1/effectif/:id",
      requireEffectifOrganismePermission("manageEffectifs"),
      returnResult(async (req) => {
        return await updateEffectifFromForm(new ObjectId(req.params.id), req.body);
      })
    )
    .post(
      "/api/v1/effectif/:id/delete",
      requireEffectifOrganismePermission("manageEffectifs"),
      returnResult(async (req) => {
        const { motif, description } = await validateFullZodObjectSchema(req.body, {
          motif: zEffectifArchive.shape.suppression.shape.motif,
          description: zEffectifArchive.shape.suppression.shape.description,
        });

        await softDeleteEffectif(new ObjectId(req.params.id), req.user._id, { motif, description });
      })
    )
    .delete(
      "/api/v1/effectif/:id",
      requireEffectifOrganismePermission("manageEffectifs"),
      returnResult(async (req) => {
        await supprimerDoublon(new ObjectId(req.params.id), req.user._id);
      })
    );

  /********************************
   * API organisation   *
   ********************************/
  authRouter.use(
    "/api/v1/organisation",
    express
      .Router()
      .get(
        "/organismes",
        returnResult(async (req) => {
          return await listOrganisationOrganismes(req.user.acl);
        })
      )
      .get(
        "/organismes/paginated",
        returnResult(async (req) => {
          const query = await validateFullZodObjectSchema(req.query, {
            page: z.coerce.number().int().positive().default(1),
            limit: z.coerce.number().int().positive().max(100).default(20),
            sort: z.enum(["nom", "nature", "transmission", "formations", "adresse"]).default("nom"),
            order: z.enum(["asc", "desc"]).default("asc"),
            search: z.string().optional(),
            departements: z.string().optional(),
            regions: z.string().optional(),
            nature: z.string().optional(),
            transmission: z.string().optional(),
            qualiopi: z.string().optional(),
            ferme: z.string().optional(),
            etatUAI: z.string().optional(),
          });
          const csv = (value?: string) => (value ? value.split(",").filter(Boolean) : undefined);
          const csvBool = (value?: string) => csv(value)?.map((item) => item === "true");
          return await listOrganisationOrganismesPaginated(req.user.acl, {
            page: query.page,
            limit: query.limit,
            sort: query.sort,
            order: query.order,
            search: query.search,
            departements: csv(query.departements),
            regions: csv(query.regions),
            nature: csv(query.nature),
            transmission: csv(query.transmission),
            qualiopi: csvBool(query.qualiopi),
            ferme: csvBool(query.ferme),
            etatUAI: csvBool(query.etatUAI),
          });
        })
      )
      .get(
        "/organismes/indicateurs",
        returnResult(async (req) => {
          return await getOrganisationIndicateursOrganismes(req.user.acl);
        })
      )
      .get(
        "/organisme",
        returnResult(async (req) => {
          return await getOrganisationOrganisme(req.user);
        })
      )
      .get(
        "/membres",
        returnResult(async (req) => {
          return await listOrganisationMembers(req.user);
        })
      )
      .post(
        "/membres/batch",
        requireAdminSiOrganisationAvecAdministrateurs,
        heavyLimiter,
        returnResult(async (req) => {
          const batchSchema = {
            emails: z.array(z.string().email()).min(1).max(50),
            roles: z.array(z.enum(["admin", "member"])).optional(),
          };
          const { emails: rawEmails, roles: rawRoles } = await validateFullZodObjectSchema(req.body, batchSchema);
          if (rawRoles !== undefined && rawRoles.length !== rawEmails.length) {
            throw Boom.badRequest("Le champ 'roles' doit être un tableau de même taille que 'emails'");
          }
          const emails = rawEmails.map((e) => e.toLowerCase().trim());
          return await batchInviteUsersToOrganisation(
            req.user,
            emails,
            (req.user as AuthContext).organisation_id,
            rawRoles
          );
        })
      )
      .delete(
        "/membres/:userId",
        requireAdminSiOrganisationAvecAdministrateurs,
        returnResult(async (req) => {
          await removeUserFromOrganisation(req.user, req.params.userId as string);
        })
      )
      .post(
        "/membres/:userId/validate",
        requireAdminSiOrganisationAvecAdministrateurs,
        returnResult(async (req) => {
          await validateMembre(req.user, req.params.userId as string);
        })
      )
      .post(
        "/membres/:userId/reject",
        requireAdminSiOrganisationAvecAdministrateurs,
        returnResult(async (req) => {
          await rejectMembre(req.user, req.params.userId as string);
        })
      )
      .put(
        "/membres/:userId/role",
        requireAdminSiOrganisationAvecAdministrateurs,
        returnResult(async (req) => {
          const { role } = await validateFullZodObjectSchema(req.body, { role: z.enum(["admin", "member"]) });
          await updateMemberRole(req.user, req.params.userId as string, role);
        })
      )
      .get(
        "/invitations",
        returnResult(async (req) => {
          return await listOrganisationPendingInvitations(req.user);
        })
      )
      .delete(
        "/invitations/:invitationId",
        requireAdminSiOrganisationAvecAdministrateurs,
        returnResult(async (req) => {
          await cancelInvitation(req.user, req.params.invitationId as string);
        })
      )
      .post(
        "/invitations/:invitationId/resend",
        requireAdminSiOrganisationAvecAdministrateurs,
        returnResult(async (req) => {
          await resendInvitationEmail(req.user, req.params.invitationId as string);
        })
      )
      .use("/mission-locale", requireMissionLocale, missionLocaleAuthentRoutes())
      .use("/france-travail", requireFranceTravail, franceTravailAuthentRoutes())
      .use("/indicateurs-ml", requireIndicateursMlAccess, indicateursMlRoutes())
  );

  /********************************
   * API droits administrateurs   *
   ********************************/

  authRouter.delete(
    "/api/v1/admin/impersonate",
    returnResult(async (req, res) => {
      if (!req.user.impersonating) {
        throw Boom.forbidden("Permissions invalides");
      }
      // génère une session classique pour retrouver les permissions admin
      const sessionToken = await createSession(req.user.email);
      responseWithCookie(res, sessionToken);
    })
  );

  authRouter.use("/api/v1/affelnet", affelnetRoutes());
  authRouter.use(
    "/api/v1/admin",
    express
      .Router()
      .use(requireAdministrator)
      .use("/users", usersAdmin())
      .use("/invitations", invitationsAdmin())
      .use("/organismes", organismesAdmin())
      .use("/reseaux", reseauxAdmin())
      .use("/effectifs", effectifsAdmin())
      .use("/transmissions", transmissionRoutesAdmin())
      .use("/affelnet", affelnetRoutesAdmin())
      .use("/opcos", opcosRoutesAdmin())
      .use("/erps", erpsRoutesAdmin())
      .use("/mission-locale", missionLocaleRoutesAdmin())
      .use("/collaborations", collaborationsAdmin())
      .use("/brevo-contacts", brevoContactsRoutesAdmin())
      .use("/demandes-activation", demandesActivationAdmin())
      .get(
        "/stats",
        returnResult(async () => {
          return await getStatOrganismes();
        })
      )
      .post(
        "/impersonate",
        returnResult(async (req, res) => {
          const organisationBody = await registrationSchema.organisation.parseAsync(req.body);
          let organisation = await organisationsDb().findOne(organisationBody);
          if (!organisation) {
            await createOrganisation(organisationBody);
            organisation = await organisationsDb().findOne(organisationBody);
          }
          if (!organisation) {
            throw Boom.notFound("Organisation introuvable");
          }
          const journaliser = () =>
            journaliserImposture({
              user: req.user,
              origine: req.user.organisation,
              cible: organisation,
              readOnly: false,
            });

          let sessionToken;
          if (organisation.type === "ORGANISME_FORMATION") {
            const userOrganisme = await organismesDb().findOne({
              siret: organisation.siret,
              uai: organisation.uai as string,
            });

            if (userOrganisme) {
              await journaliser();
              sessionToken = await createSession(req.user.email, {
                impersonatedOrganisation: { ...organisation, organisme_id: userOrganisme._id },
              });
            } else {
              throw new Error("Organisme non trouvé.");
            }
          } else {
            await journaliser();
            sessionToken = await createSession(req.user.email, {
              impersonatedOrganisation: organisation,
            });
          }

          responseWithCookie(res, sessionToken);
        })
      )
      .get(
        "/organismes-duplicates",
        returnResult(async () => {
          return await getDuplicatesOrganismes();
        })
      )
      .post(
        "/fusion-organismes",
        returnResult(async (req) => {
          const { organismeFiableId, organismeSansUaiId } = z
            .object({ organismeFiableId: z.string(), organismeSansUaiId: z.string() })
            .parse(req.body);

          await mergeOrganismeSansUaiDansOrganismeFiable(
            new ObjectId(organismeSansUaiId),
            new ObjectId(organismeFiableId)
          );
        })
      )
  );

  app.use("/api/v1/onboarding/connexion-info", publicLimiter, connexionInfoRouter());
  app.use(authRouter);
}
