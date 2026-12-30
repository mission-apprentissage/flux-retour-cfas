import * as Boom from "@hapi/boom";
import { ObjectId } from "mongodb";
import { organisationAvecAdministrateurs } from "shared";
import type { IOrganisationMissionLocale } from "shared/models";
import { IInvitation } from "shared/models/data/invitations.model";

import { mettreEnFileInvitezCollaborateurs } from "@/common/actions/admin/demandes-activation-relances.actions";
import logger from "@/common/logger";
import {
  auditLogsDb,
  invitationsArchiveDb,
  invitationsDb,
  organisationsDb,
  organismesDb,
  usersMigrationDb,
} from "@/common/model/collections";
import { sendEmail } from "@/common/services/mailer/mailer";
import { empreinteEmail } from "@/common/utils/cryptoUtils";
import { createActivationToken, createResetPasswordToken } from "@/common/utils/jwtUtils";
import { getCurrentTime } from "@/common/utils/timeUtils";
import { RegistrationCfaSchema } from "@/common/validation/registrationCfaSchema";
import { RegistrationSchema, RegistrationUnknownNetworkSchema } from "@/common/validation/registrationSchema";
import config from "@/config";

import { AuthContext } from "../model/internal/AuthContext.js";

import {
  activateMissionLocaleAtAdminValidation,
  isMissionLocaleActivated,
} from "./admin/mission-locale/mission-locale.admin.actions";
import { enqueueBrevoContactSync, enqueueBrevoOrganisationContactSync } from "./brevo/contacts/enqueue-sync";
import { enqueueBrevoEvent } from "./brevo/events/enqueue-event";
import {
  archiverInvitation,
  buildOrganisationLabel,
  createOrganisation,
  getOrganisationById,
  getOrganisationIdsPouvantValider,
} from "./organisations.actions";
import { getOrganismeByUAIAndSIRET } from "./organismes/organismes.actions";
import { resumeCollab } from "./organismes/organismes.admin.actions";
import { createSession } from "./sessions.actions";
import {
  authenticate,
  createUser,
  getUserByEmail,
  isEmailAlreadyUsed,
  updateUserLastConnection,
} from "./users.actions";

/** Le compte est déjà confirmé : un échec de l'activation (snapshots, stats) est journalisé sans faire échouer la requête. */
async function activerMissionLocaleSansBloquer(missionLocaleId: ObjectId) {
  try {
    await activateMissionLocaleAtAdminValidation(missionLocaleId, new Date());
  } catch (err) {
    logger.error({ err, missionLocaleId }, "activation de la Mission Locale à l'inscription d'un invité échouée");
  }
}

export async function register(registration: RegistrationSchema): Promise<{
  account_status: "PENDING_EMAIL_VALIDATION" | "CONFIRMED";
}> {
  const alreadyExists = await getUserByEmail(registration.user.email);
  let registrationExtraData: { organisme_id?: string } = {};
  if (alreadyExists) {
    throw Boom.conflict("Cet email est déjà utilisé.");
  }

  const orga = registration.organisation;

  // on s'assure que l'organisme existe pour un OF
  const type = orga.type;
  if (type === "ORGANISME_FORMATION") {
    const { uai, siret } = orga;
    const organisme = await getOrganismeByUAIAndSIRET(uai, siret);
    if (!organisme) {
      throw Boom.badRequest("Aucun organisme trouvé");
    }
    registrationExtraData.organisme_id = organisme._id.toString();
  }

  // Une ML se retrouve par son ml_id : l'UI renvoie une copie prise au moment du choix, dont
  // derniere_activite ou activated_at ont pu changer, et l'on créait alors un doublon.
  const organisation =
    orga.type === "MISSION_LOCALE"
      ? await organisationsDb().findOne({ type: "MISSION_LOCALE", ml_id: orga.ml_id })
      : await organisationsDb().findOne(orga);
  if (orga.type === "MISSION_LOCALE" && !organisation) {
    throw Boom.badRequest("Mission locale introuvable");
  }
  const organisationId = organisation
    ? organisation._id
    : await createOrganisation({
        ...orga,
        ...registrationExtraData,
      });

  const invitation = await invitationsDb().findOne({
    organisation_id: organisationId,
    email: registration.user.email,
  });
  if (invitation) {
    if (orga.type === "ORGANISME_FORMATION") {
      throw Boom.badRequest("Une invitation CFA est en attente pour cet email. Utilisez le lien reçu par email.");
    }
    if (invitation.expires_at && getCurrentTime() > invitation.expires_at) {
      throw Boom.unauthorized("Le lien d'invitation a expiré. Veuillez demander une nouvelle invitation.");
    }
    if (registration.invitationToken !== invitation.token) {
      throw Boom.badRequest("Une invitation est en attente pour cet email. Utilisez le lien reçu par email.");
    }
  }

  const userId = await createUser(registration.user, organisationId);

  // si l'utilisateur est invité, alors on juge son email comme validé et ses permissions valides
  if (invitation) {
    // Lu avant la confirmation : ce compte va la faire basculer, or on ne veut
    // émettre l'événement Brevo que sur la transition inactive → active.
    const mlWasActivated = orga.type === "MISSION_LOCALE" ? await isMissionLocaleActivated(organisationId) : true;

    await usersMigrationDb().updateOne(
      {
        _id: userId,
      },
      {
        $set: {
          account_status: "CONFIRMED",
          confirmed_at: new Date(),
          ...(invitation.role ? { organisation_role: invitation.role } : {}),
        },
      }
    );
    await archiverInvitation(invitation);
    await invitationsDb().deleteOne({ _id: invitation._id });
    await enqueueBrevoContactSync(userId);
    // Transition -> CONFIRMED (invitation) : émet l'événement Brevo pour le scénario d'automation.
    await enqueueBrevoEvent("account-confirmed", { userId: userId.toString() });

    // L'invitation vaut validation : le premier compte active la ML comme le ferait
    // l'admin, puis on rafraîchit son contact générique (événement sur la transition seule).
    if (orga.type === "MISSION_LOCALE") {
      if (!mlWasActivated) {
        await activerMissionLocaleSansBloquer(organisationId);
      }
      await enqueueBrevoOrganisationContactSync(organisationId);
      if (!mlWasActivated) {
        await enqueueBrevoEvent("account-confirmed-ml-generic", { userId: userId.toString() });
      }
    }

    return {
      account_status: "CONFIRMED",
    };
  } else {
    await sendEmail(registration.user.email, "activation_user", {
      recipient: {
        civility: registration.user.civility,
        nom: registration.user.nom,
        prenom: registration.user.prenom,
      },
      tdbEmail: config.email,
      activationToken: createActivationToken(registration.user.email),
    });

    await usersMigrationDb().updateOne({ _id: userId }, { $set: { last_activation_email_sent_at: new Date() } });

    await enqueueBrevoContactSync(userId);

    return {
      account_status: "PENDING_EMAIL_VALIDATION",
    };
  }
}

export async function login(email: string, password: string): Promise<string> {
  const user = await authenticate(email, password);
  if (!user) {
    throw Boom.unauthorized("Votre identifiant ou votre mot de passe est incorrect");
  }
  if (user.account_status !== "CONFIRMED") {
    throw Boom.forbidden("Votre compte n'est pas encore validé.");
  }

  await updateUserLastConnection(user._id);

  try {
    await resumeCollabOnReconnection(user.organisation_id, user._id);
  } catch (err) {
    logger.error({ err, userId: user._id }, "collab resume on reconnection failed");
  }

  try {
    await mettreEnFileInvitezCollaborateurs(user);
  } catch (err) {
    logger.error({ err, userId: user._id }, "invitez vos collaborateurs : mise en file en échec");
  }

  const sessionToken = await createSession(email);
  return sessionToken;
}

async function resumeCollabOnReconnection(organisationId: ObjectId, userId: ObjectId) {
  const organisation = await organisationsDb().findOne(
    { _id: organisationId },
    { projection: { type: 1, organisme_id: 1 } }
  );
  if (organisation?.type !== "ORGANISME_FORMATION" || !organisation.organisme_id) {
    return;
  }
  await resumeCollab(new ObjectId(organisation.organisme_id), { reason: "reconnexion", userId });
}

/**
 * Confirmation de l'email d'un utilisateur.
 *
 * Deux branches :
 * - Utilisateur CFA venu d'une invitation (`organisation_role` défini) → passe
 *   directement à CONFIRMED et reçoit le mail de bienvenue `confirmation_cfa`.
 * - Utilisateur standard → passe en PENDING_ADMIN_VALIDATION (flow existant).
 */
export async function activateUser(ctx: AuthContext) {
  const gestionnaires = await usersMigrationDb().countDocuments({
    organisation_id: { $in: await getOrganisationIdsPouvantValider(ctx.organisation_id, ctx.organisation) },
    account_status: "CONFIRMED",
    ...(organisationAvecAdministrateurs(ctx.organisation.type) ? { organisation_role: "admin" } : {}),
  });

  // tant que l'utilisateur n'est pas confirmé
  if (ctx.account_status === "PENDING_EMAIL_VALIDATION") {
    if (ctx.organisation_role) {
      // Lu avant la confirmation, pour ne réagir qu'à la transition (cf. `register`).
      const mlWasActivated = await isMissionLocaleActivated(ctx.organisation_id);

      const res = await usersMigrationDb().updateOne(
        {
          email: ctx.email,
          account_status: "PENDING_EMAIL_VALIDATION",
        },
        {
          $set: {
            account_status: "CONFIRMED",
            confirmed_at: new Date(),
          },
        }
      );
      if (res.modifiedCount === 0) {
        throw Boom.badRequest("Permissions invalides");
      }

      const organisation = await getOrganisationById(ctx.organisation_id);
      let cfaName = "Organisme";
      if (organisation.type === "ORGANISME_FORMATION") {
        const organisme = await organismesDb().findOne({
          siret: organisation.siret,
          ...(organisation.uai ? { uai: organisation.uai } : {}),
        });
        cfaName = organisme?.nom || organisme?.enseigne || organisme?.raison_sociale || "Organisme";
      }
      await sendEmail(ctx.email, "confirmation_cfa", {
        recipient: { prenom: ctx.prenom },
        cfaName,
      });

      // Transition -> CONFIRMED (activation CFA) : émet l'événement Brevo.
      await enqueueBrevoEvent("account-confirmed", { userId: ctx._id.toString() });

      // Cas marginal mais réel : un agent de ML invité avec un rôle passe ici
      // sans repasser par la validation admin.
      if (organisation.type === "MISSION_LOCALE") {
        if (!mlWasActivated) {
          await activerMissionLocaleSansBloquer(ctx.organisation_id);
        }
        await enqueueBrevoOrganisationContactSync(ctx.organisation_id);
        if (!mlWasActivated) {
          await enqueueBrevoEvent("account-confirmed-ml-generic", { userId: ctx._id.toString() });
        }
      }
    } else {
      const res = await usersMigrationDb().updateOne(
        {
          email: ctx.email,
          account_status: "PENDING_EMAIL_VALIDATION",
        },
        {
          $set: {
            account_status: "PENDING_ADMIN_VALIDATION",
          },
        }
      );
      if (res.modifiedCount === 0) {
        throw Boom.badRequest("Permissions invalides");
      }

      await sendEmail("tableau-de-bord@apprentissage.beta.gouv.fr", "validation_user_by_tdb_team", {
        user: {
          _id: ctx._id.toString(),
          civility: ctx.civility,
          prenom: ctx.prenom,
          nom: ctx.nom,
          email: ctx.email,
        },
        organisationLabel: await buildOrganisationLabel(ctx.organisation_id),
      });
    }

    // Le statut vient de changer (→ CONFIRMED ou PENDING_ADMIN_VALIDATION) : on
    // synchronise le contact Brevo. `ctx._id` car `activateUser` n'a pas de `userId`.
    await enqueueBrevoContactSync(ctx._id);
  }

  // renvoi du statut du compte pour rediriger l'utilisateur si son statut change
  return {
    account_status: (
      await usersMigrationDb().findOne(
        { email: ctx.email },
        {
          projection: {
            _id: 0,
            account_status: 1,
          },
        }
      )
    )?.account_status,
    validationByGestionnaire: gestionnaires > 0,
  };
}

export async function sendForgotPasswordRequest(email: string) {
  const user = await getUserByEmail(email);
  if (!user) {
    logger.warn({ email: empreinteEmail(email) }, "forgot-password: missing user");
    return;
  }
  const orga = await getOrganisationById(user?.organisation_id);

  const token = createResetPasswordToken(user.email);
  sendEmail(user.email, "reset_password", {
    recipient: {
      civility: user.civility,
      prenom: user.prenom,
      nom: user.nom,
      email: user.email,
    },
    resetPasswordToken: token,
    role: orga.type,
  });
}

export async function registerUnknownNetwork(registrationUnknownNetwork: RegistrationUnknownNetworkSchema) {
  // On stocke la demande dans les logs d'audits
  await auditLogsDb().insertOne({
    action: "register-unknown-network",
    date: new Date(),
    data: { email: registrationUnknownNetwork.email, reseau: registrationUnknownNetwork.unknownNetwork },
  });

  // Notification à l'administrateur TDB
  await sendEmail("tableau-de-bord@apprentissage.beta.gouv.fr", "register_unknown_network", {
    email: registrationUnknownNetwork.email,
    reseau: registrationUnknownNetwork.unknownNetwork,
  });
}

/**
 * Inscription CFA via token d'invitation — sans civility, sans saisie d'organisation.
 *
 * Flow (PRD Bloc 2/3) : création du compte en PENDING_EMAIL_VALIDATION + envoi
 * d'un mail d'activation. Le compte devient CONFIRMED lorsque l'utilisateur
 * clique sur le lien d'activation (cf. `activateUser`).
 */
export async function registerCfa(data: RegistrationCfaSchema): Promise<{
  account_status: "PENDING_EMAIL_VALIDATION";
}> {
  const invitation = await invitationsDb().findOne<IInvitation>({ token: data.token });
  if (!invitation) {
    throw Boom.notFound("Jeton d'invitation non valide");
  }
  if (invitation.expires_at && getCurrentTime() > invitation.expires_at) {
    throw Boom.unauthorized("Le lien d'invitation a expiré. Veuillez demander une nouvelle invitation.");
  }

  if (await isEmailAlreadyUsed(invitation.email)) {
    throw Boom.conflict("Cet email est déjà utilisé.");
  }

  const isAdmin = invitation.role === "admin";

  await archiverInvitation(invitation);

  let userId: ObjectId | null = null;
  try {
    userId = await createUser(
      {
        email: invitation.email,
        nom: data.nom,
        prenom: data.prenom,
        telephone: data.telephone,
        fonction: data.fonction,
        password: data.password,
        has_accept_cgu_version: data.has_accept_cgu_version,
      },
      invitation.organisation_id
    );

    if (invitation.role) {
      await usersMigrationDb().updateOne({ _id: userId }, { $set: { organisation_role: invitation.role } });
    }

    await invitationsDb().deleteOne({ _id: invitation._id });
  } catch (err) {
    await invitationsArchiveDb().deleteOne({ _id: invitation._id });
    if (userId) {
      await usersMigrationDb().deleteOne({ _id: userId });
    }
    throw err;
  }

  await sendEmail(invitation.email, "activation_cfa", {
    recipient: {
      nom: data.nom,
      prenom: data.prenom,
    },
    activationToken: createActivationToken(invitation.email),
    isAdmin,
  });

  await usersMigrationDb().updateOne({ _id: userId }, { $set: { last_activation_email_sent_at: new Date() } });

  if (userId) {
    await enqueueBrevoContactSync(userId);
  }

  return { account_status: "PENDING_EMAIL_VALIDATION" };
}

/**
 * Retourne les infos nécessaires au wizard d'onboarding CFA :
 * - infos établissement (nom, adresse, UAI, SIRET)
 * - liste des ML du même département
 * - nombre de CFA connectés sur le département
 */
export async function getCfaOnboardingInfo(token: string) {
  const invitation = await invitationsDb().findOne({ token });
  if (!invitation) {
    throw Boom.notFound("Jeton d'invitation non valide");
  }
  if (invitation.expires_at && getCurrentTime() > invitation.expires_at) {
    throw Boom.unauthorized("Le lien d'invitation a expiré. Veuillez demander une nouvelle invitation.");
  }

  const organisation = await getOrganisationById(invitation.organisation_id);
  if (organisation.type !== "ORGANISME_FORMATION") {
    throw Boom.badRequest("Cette invitation ne concerne pas un CFA");
  }

  const organisme = await organismesDb().findOne(
    {
      siret: organisation.siret,
      ...(organisation.uai ? { uai: organisation.uai } : {}),
    },
    { projection: { nom: 1, enseigne: 1, raison_sociale: 1, adresse: 1 } }
  );

  const departement = organisme?.adresse?.departement;

  const missionsLocales = departement
    ? await organisationsDb()
        .find(
          { type: "MISSION_LOCALE", "adresse.departement": departement },
          { projection: { _id: 1, nom: 1, adresse: 1 } }
        )
        .toArray()
    : [];

  const cfaBetaOrganisations = departement
    ? await organisationsDb()
        .find(
          {
            type: "ORGANISME_FORMATION",
            ml_beta_activated_at: { $exists: true },
          },
          { projection: { organisme_id: 1 } }
        )
        .toArray()
    : [];

  const cfaBetaOrganismeIds = cfaBetaOrganisations.flatMap((o) =>
    "organisme_id" in o && o.organisme_id ? [new ObjectId(o.organisme_id)] : []
  );

  const cfaConnectesCount =
    cfaBetaOrganismeIds.length > 0
      ? await organismesDb().countDocuments({
          _id: { $in: cfaBetaOrganismeIds },
          "adresse.departement": departement,
        })
      : 0;

  return {
    email: invitation.email,
    role: invitation.role,
    etablissement: {
      nom: organisme?.nom || organisme?.enseigne || organisme?.raison_sociale || "Organisme",
      adresse: organisme?.adresse
        ? `${organisme.adresse.numero ?? ""} ${organisme.adresse.voie ?? ""} ${organisme.adresse.code_postal ?? ""} ${organisme.adresse.commune ?? ""}`
            .replace(/\s+/g, " ")
            .trim()
        : "",
      commune: organisme?.adresse?.commune ?? "",
      uai: organisation.uai,
      siret: organisation.siret,
      departement,
    },
    missionsLocales: missionsLocales.map((ml) => {
      const details = ml as IOrganisationMissionLocale;
      return {
        _id: ml._id,
        nom: details.nom,
        commune: details.adresse?.commune,
        codePostal: details.adresse?.code_postal,
      };
    }),
    cfaConnectesCount,
  };
}
