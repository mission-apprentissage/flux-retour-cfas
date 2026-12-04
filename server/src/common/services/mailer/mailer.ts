import { omit } from "lodash-es";
import nodemailer, { type Transporter } from "nodemailer";
import type SMTPTransport from "nodemailer/lib/smtp-transport";
import { htmlToText } from "nodemailer-html-to-text";

import { sendStoredEmail } from "@/common/actions/emails.actions";
import { getPublicUrl, generateHtml } from "@/common/utils/emailsUtils";
import { __dirname } from "@/common/utils/esmUtils";
import { getStaticFilePath } from "@/common/utils/getStaticFilePath";
import config from "@/config";

function createTransporter(smtp: SMTPTransport.Options & { auth?: { user?: string; pass?: string } }) {
  const needsAuthentication = !!smtp.auth?.user;
  const transporter = nodemailer.createTransport(needsAuthentication ? smtp : omit(smtp, ["auth"]));
  transporter.use("compile", htmlToText({ ignoreImage: true }));
  return transporter;
}

const CODES_ECHEC_CONNEXION = new Set(["ETIMEDOUT", "ESOCKET", "ECONNECTION"]);

/** Échec pendant la connexion, avant tout échange du message : le renvoyer ne crée pas de doublon. */
function estEchecDeConnexion(err: unknown): boolean {
  const { code, command } = (err ?? {}) as { code?: string; command?: string };
  return command === "CONN" && code !== undefined && CODES_ECHEC_CONNEXION.has(code);
}

export interface SendEmailOptions {
  noreply?: boolean;
}

export interface EmailTemplate<T extends TemplateName = TemplateName> {
  subject: string;
  templateFile: string;
  data: TemplatePayloads[T] & { token?: string };
}

export function createMailerService(
  transporter: Transporter = createTransporter({
    ...config.smtp,
    port: config.smtp.port ? Number(config.smtp.port) : undefined,
    secure: false,
    requireTLS: config.env === "production",
    // Par défaut 2 min pour la connexion et 10 min d'inactivité : un serveur muet bloquait le job.
    connectionTimeout: 30_000,
    greetingTimeout: 30_000,
    socketTimeout: 30_000,
  })
) {
  async function sendEmailMessage(to: string, template: EmailTemplate, options?: SendEmailOptions) {
    const { subject, data } = template;

    const from = options?.noreply
      ? { name: config.email_noreply_from, address: config.email_noreply }
      : { name: config.email_from, address: config.email };

    const message = {
      from,
      to,
      subject,
      html: await generateHtml(to, template),
      list: {
        help: "https://mission-apprentissage.gitbook.io/general/les-services-en-devenir/accompagner-les-futurs-apprentis", // TODO [metier/tech]
        unsubscribe: getPublicUrl(`/api/emails/${data.token}/unsubscribe`),
      },
    };

    try {
      const { messageId } = await transporter.sendMail(message);
      return messageId;
    } catch (err) {
      if (!estEchecDeConnexion(err)) throw err;
      const { messageId } = await transporter.sendMail(message);
      return messageId;
    }
  }

  return {
    sendEmailMessage,
  };
}

export async function sendEmail<T extends TemplateName>(
  recipient: string,
  template: T,
  payload: TemplatePayloads[T],
  options?: SendEmailOptions
): Promise<void> {
  // identifiant email car stocké en BDD et possibilité de le consulter via navigateur
  await sendStoredEmail(
    recipient,
    template,
    payload,
    {
      subject: templatesTitleFuncs[template](payload),
      templateFile: getStaticFilePath(`./emails/${template}.mjml.ejs`),
      data: payload,
    },
    options
  );
}

export function getEmailInfos<T extends TemplateName>(template: T, payload: TemplatePayloads[T]): EmailTemplate<T> {
  return {
    subject: templatesTitleFuncs[template](payload),
    templateFile: getStaticFilePath(`./emails/${template}.mjml.ejs`),
    data: payload,
  };
}

const templatesTitleFuncs: TemplateTitleFuncs = {
  activation_user: () => "Activation de votre compte",
  invitation_organisation: (payload) =>
    payload.author
      ? `${payload.author.civility} ${payload.author.nom} vous invite à rejoindre le tableau de bord de l'apprentissage`
      : "Invitation à rejoindre le Tableau de bord de l'apprentissage",
  notify_access_granted: () => "Votre demande d'accès a été acceptée",
  notify_access_granted_ofa: () => "Votre demande d’accès a été acceptée",
  notify_access_rejected: () => "Votre demande d'accès a été refusée",
  notify_invitation_rejected: () => "Votre invitation à rejoindre le tableau de bord de l'apprentissage n'a pas abouti",
  reminder_missing_configuration_and_data: () => "Finalisez votre configuration de votre moyen de transmission",
  reminder_missing_data: () => "Nous n'avons pas reçu vos effectifs",
  reset_password: () => "Réinitialisation du mot de passe",
  validation_user_by_orga_gestionnaire: (payload) =>
    `Demande d'accès à votre organisation ${payload.organisationLabel}`,
  validation_user_by_tdb_team: (payload) => `[ADMIN] Demande d'accès à l'organisation ${payload.organisationLabel}`,
  register_unknown_network: () => `[ADMIN] Demande d'accès au tableau de bord : nouveau réseau signalé`,
  mission_locale_weekly_recap: (payload) => {
    const n = payload.effectifs_souhaite_rdv;
    if (n === 0) return "Votre rapport hebdomadaire — Tableau de bord de l'apprentissage";
    if (n === 1) return "1 jeune a confirmé vouloir un accompagnement avec la Mission Locale et attend votre retour.";
    return `${n} jeunes ont confirmé vouloir un accompagnement avec la Mission Locale et attendent votre retour.`;
  },
  mission_locale_daily_recap: (payload) =>
    `${payload.effectifs_count} nouveau${payload.effectifs_count > 1 ? "x" : ""} jeune${payload.effectifs_count > 1 ? "s" : ""} à traiter de ${payload.cfa.nom}`,
  cfa_daily_recap: (payload) =>
    `La Mission Locale ${payload.mission_locale.nom} a du nouveau sur l'accompagnement de vos jeunes en rupture`,
  whatsapp_callback_notification: (payload) =>
    `📞 ${payload.effectif.prenom} ${payload.effectif.nom} souhaite être recontacté(e)`,
  mission_locale_prequalif_yes: (payload) =>
    `✅ ${payload.jeune.prenom} ${payload.jeune.nom} souhaite un RDV avec votre Mission Locale`,
  whatsapp_nohelp_notification: (payload) =>
    `❌ ${payload.effectif.prenom} ${payload.effectif.nom} ne souhaite pas être recontacté(e)`,
  invitation_cfa_admin: () => "Invitation | Tableau de bord de l'apprentissage : activez votre compte d'administrateur",
  confirmation_cfa: () => "Confirmation email | Bienvenue, vous pouvez accéder au service",
  activation_cfa: () => "Confirmation email | Dernier clic pour accéder au service",
};

// Pour chaque template, déclarer les champs qui sont utilisés dans le template
// token: string; // obligatoire et commun à tous les emails, ajouté automatiquement dans l'emails.actions
export type TemplatePayloads = {
  activation_user: {
    recipient: {
      civility?: string;
      nom: string;
      prenom: string;
    };
    tdbEmail: string;
    activationToken: string;
  };
  invitation_organisation: {
    /** Absent quand un administrateur invite : le mail part au nom de l'équipe du Tableau de bord. */
    author?: {
      civility?: string;
      nom: string;
      prenom: string;
      email: string;
    };
    organisationLabel: string;
    invitationToken: string;
  };
  notify_access_granted: {
    recipient: {
      civility?: string;
      nom: string;
      prenom: string;
    };
    organisationLabel: string;
  };
  notify_access_granted_ofa: {
    recipient: {
      civility?: string;
      nom: string;
      prenom: string;
    };
    organisationLabel: string;
  };
  notify_access_rejected: {
    recipient: {
      civility?: string;
      nom: string;
      prenom: string;
    };
    organisationLabel: string;
  };
  notify_invitation_rejected: {
    recipient: {
      civility?: string;
      nom: string;
      prenom: string;
    };
    invitation: {
      date: string;
      email: string;
    };
  };
  reminder_missing_configuration_and_data: {
    recipient: {
      civility?: string;
      nom: string;
      prenom: string;
    };
  };
  reminder_missing_data: {
    recipient: {
      civility?: string;
      nom: string;
      prenom: string;
    };
    mode_de_transmission: string;
    erp: string;
    erp_unsupported: string;
  };
  reset_password: {
    recipient: {
      civility?: string;
      nom: string;
      prenom: string;
      email: string;
    };
    resetPasswordToken: string;
    role: string;
  };
  validation_user_by_orga_gestionnaire: {
    recipient: {
      civility?: string;
      nom: string;
      prenom: string;
    };
    user: {
      _id: string;
      civility?: string;
      nom: string;
      prenom: string;
      email: string;
    };
    organisationLabel: string;
  };
  validation_user_by_tdb_team: {
    user: {
      _id: string;
      civility?: string;
      nom: string;
      prenom: string;
      email: string;
    };
    organisationLabel: string;
  };
  register_unknown_network: {
    email: string;
    reseau: string;
  };
  mission_locale_weekly_recap: {
    recipient: {
      nom: string;
      prenom: string;
    };
    effectifs_prioritaire: number;
    effectifs_a_traiter: number;
    effectifs_a_recontacter: number;
    effectifs_whatsapp_callback: number;
    effectifs_souhaite_rdv: number;
    total: number;
    date_debut: string;
    date_fin: string;
    mission_locale: {
      id: number;
      nom: string;
    };
    link_souhaite_rdv: string;
    link_prioritaire: string;
    link_a_traiter: string;
    link_a_recontacter: string;
  };
  mission_locale_daily_recap: {
    recipient: {
      nom: string;
      prenom: string;
    };
    cfa: {
      nom: string;
      siret?: string;
    };
    effectifs_count: number;
    mission_locale: {
      id: number;
      nom: string;
    };
  };
  cfa_daily_recap: {
    cfa: {
      nom: string;
      prenom: string;
    };
    mission_locale: {
      nom: string;
    };
    effectifs_count: number;
    jeunes?: Array<{
      nom: string;
      prenom: string;
    }>;
  };
  whatsapp_callback_notification: {
    recipient: {
      nom: string;
      prenom: string;
    };
    effectif: {
      prenom: string;
      nom: string;
    };
    lien_fiche: string;
    date_contacte_sans_retour: string;
  };
  whatsapp_nohelp_notification: {
    recipient: {
      nom: string;
      prenom: string;
    };
    effectif: {
      prenom: string;
      nom: string;
    };
    lien_fiche: string;
    date_contacte_sans_retour: string;
  };
  mission_locale_prequalif_yes: {
    recipient: {
      nom: string;
      prenom: string;
    };
    jeune: {
      prenom: string;
      nom: string;
    };
    deep_link: string;
  };
  invitation_cfa_admin: {
    recipient: {
      prenom: string;
      nom: string;
    };
    cfaName: string;
    cfaCity: string;
    cfaPostalCode: string;
    requestDate: string;
    invitationToken: string;
  };
  confirmation_cfa: {
    recipient: {
      prenom: string;
    };
    cfaName: string;
  };
  activation_cfa: {
    recipient: {
      prenom: string;
      nom: string;
    };
    activationToken: string;
    isAdmin: boolean;
  };
};

export type TemplateName = keyof TemplatePayloads;

type TemplateSubjectFunc<T extends TemplateName, Payload = TemplatePayloads[T]> = (payload: Payload) => string;
type TemplateTitleFuncs = { [types in TemplateName]: TemplateSubjectFunc<types> };
