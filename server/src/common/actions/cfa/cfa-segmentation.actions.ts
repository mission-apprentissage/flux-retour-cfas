import type { ObjectId } from "bson";
import {
  CFA_ADOPTION_VARIATION_DAYS,
  CFA_DEPLOIEMENT_REFERENCE_DATE,
  CFA_RELANCE_DELAI_DAYS,
} from "shared/constants/collaboration";
import type { WebinaireModele } from "shared/constants/webinaires";
import type {
  CfaEligibilite,
  CfaListe,
  ICfaAdoptionStats,
  ICfaDeploiementStats,
} from "shared/models/data/nationalStats.model";
import { normalizeToUTCDay, subtractDaysUTC } from "shared/utils/date";

import { buildDossierEnvoyeMatch } from "@/common/actions/admin/collaborations/collaboration-stats.actions";
import {
  buildCfaActifMatch,
  buildCfaTerritoireMatch,
  type CfaTerritoire,
} from "@/common/actions/cfa/cfa-stats.actions";
import { findEligibleOrganismes } from "@/common/actions/organismes/deca-cfa-eligibility";
import {
  demandesActivationCfaDb,
  invitationsArchiveDb,
  invitationsDb,
  missionLocaleCfaInvitationsDb,
  missionLocaleEffectifsDb,
  organisationsDb,
  organismesDb,
  usersMigrationDb,
} from "@/common/model/collections";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface ICfaSegmentationFacts {
  eligible: boolean;
  /** Demande d'activation non refusée par la moulinette, utilisateur confirmé ou invitation (admin ou sans rôle) : le compte TBA n'est pas requis. */
  contactAdmin: boolean;
  compteConfirme: boolean;
  derniereConnexion: Date | null;
  derniereActiviteOrganisation: Date | null;
  /** Plus ancienne connexion ou activité connue à partir du 20/09/2026 : sert à savoir si le CFA était « connecté » à une date passée. */
  premiereActiviteDepuisReference: Date | null;
  nbCollaborations: number;
  premiereCollaboration: Date | null;
  /** Date d'envoi du dernier dossier (`acc_conjoint_at`), qui ne bouge pas quand le dossier est modifié ensuite. */
  derniereCollaboration: Date | null;
  derniereInvitation: Date | null;
}

export interface ICfaClassification {
  eligibilite: CfaEligibilite;
  connecte: boolean;
  aCollabore: boolean;
  listes: Record<CfaListe, boolean>;
  /** Modèles de webinaire dont le CFA relève ; l'invitation exige en plus un contact admin (éligibilité « oui »). */
  modeles: Record<WebinaireModele, boolean>;
}

const isSince = (date: Date | null, reference: Date) => !!date && date.getTime() >= reference.getTime();

export function classifyCfa(facts: ICfaSegmentationFacts, now: Date = new Date()): ICfaClassification {
  const seuilRelance = now.getTime() - CFA_RELANCE_DELAI_DAYS * DAY_MS;

  const eligibilite: CfaEligibilite = !facts.eligible ? "non" : facts.contactAdmin ? "oui" : "a_completer";
  const connecte =
    isSince(facts.derniereConnexion, CFA_DEPLOIEMENT_REFERENCE_DATE) ||
    isSince(facts.derniereActiviteOrganisation, CFA_DEPLOIEMENT_REFERENCE_DATE);
  const aCollabore = facts.nbCollaborations > 0;

  const inviteSansSuite =
    !!facts.derniereInvitation &&
    facts.derniereInvitation.getTime() <= seuilRelance &&
    (!facts.compteConfirme || !aCollabore);
  const derniereCollaborationAncienne =
    !!facts.derniereCollaboration && facts.derniereCollaboration.getTime() < seuilRelance;

  return {
    eligibilite,
    connecte,
    aCollabore,
    listes: {
      a_acquerir: eligibilite === "oui" && !connecte && !aCollabore,
      a_mobiliser: facts.eligible && connecte && !aCollabore,
      a_completer: eligibilite === "a_completer",
      a_relancer: facts.eligible && (inviteSansSuite || derniereCollaborationAncienne),
    },
    modeles: {
      inviter_nouveaux_cfa: eligibilite === "oui" && !connecte && !aCollabore,
      mobiliser_premiere_collaboration: facts.eligible && connecte && !aCollabore,
      relancer_cfa_peu_actifs: facts.eligible && derniereCollaborationAncienne,
      sans_modele: facts.eligible,
    },
  };
}

const isBefore = (date: Date | null, limit: Date) => !!date && date.getTime() < limit.getTime();

export const avaitCollabore = (facts: ICfaSegmentationFacts, date: Date) => isBefore(facts.premiereCollaboration, date);

/** Compte TBA : connecté depuis le 20/09/2026 ou déjà collaboré, tel qu'on pouvait le constater à `date`. */
export const avaitCompteTba = (facts: ICfaSegmentationFacts, date: Date) =>
  isBefore(facts.premiereActiviteDepuisReference, date) || avaitCollabore(facts, date);

const minDate = (...dates: Array<Date | null | undefined>): Date | null =>
  dates.reduce<Date | null>((min, date) => (date && (!min || date < min) ? date : min), null);

const maxDate = (...dates: Array<Date | null | undefined>): Date | null =>
  dates.reduce<Date | null>((max, date) => (date && (!max || date > max) ? date : max), null);

type OrganisationCfa = { _id: ObjectId; organisme_id?: string; derniere_activite?: Date | null };

/**
 * Faits nécessaires à la segmentation, par organisme (clé : `_id` en chaîne). Un organisme sans aucun fait
 * (ni compte, ni invitation, ni collaboration) est quand même présent dans la Map.
 */
export async function loadCfaSegmentationFacts(organismeIds: ObjectId[]): Promise<Map<string, ICfaSegmentationFacts>> {
  const facts = new Map<string, ICfaSegmentationFacts>();
  if (organismeIds.length === 0) return facts;

  const [eligibles, organisations, collaborations, demandes, invitationsMl] = await Promise.all([
    findEligibleOrganismes(organismeIds),
    organisationsDb()
      .find(
        { type: "ORGANISME_FORMATION", organisme_id: { $in: organismeIds.map((id) => id.toString()) } },
        { projection: { _id: 1, organisme_id: 1, derniere_activite: 1 } }
      )
      .toArray() as Promise<OrganisationCfa[]>,
    missionLocaleEffectifsDb()
      .aggregate<{ _id: ObjectId; nb: number; first: Date | null; last: Date | null }>([
        { $match: buildDossierEnvoyeMatch(new Date(), organismeIds, null) },
        {
          $group: {
            _id: "$effectif_snapshot.organisme_id",
            nb: { $sum: 1 },
            first: { $min: "$organisme_data.acc_conjoint_at" },
            last: { $max: "$organisme_data.acc_conjoint_at" },
          },
        },
      ])
      .toArray(),
    demandesActivationCfaDb()
      .aggregate<{ _id: ObjectId; last: Date | null }>([
        { $match: { organisme_id: { $in: organismeIds }, branche: { $ne: "refus" } } },
        {
          $group: {
            _id: "$organisme_id",
            last: {
              $max: {
                $cond: [
                  {
                    $and: [
                      { $in: ["$statut", ["envoyee", "invitation_expiree"]] },
                      { $in: ["$branche_envoyee", ["activation", "compte_existant"]] },
                    ],
                  },
                  "$envoyee_at",
                  null,
                ],
              },
            },
          },
        },
      ])
      .toArray(),
    missionLocaleCfaInvitationsDb()
      .aggregate<{ _id: ObjectId; last: Date }>([
        { $match: { organisme_id: { $in: organismeIds } } },
        { $group: { _id: "$organisme_id", last: { $max: "$created_at" } } },
      ])
      .toArray(),
  ]);

  const organisationIds = organisations.map((organisation) => organisation._id);
  const organismeIdByOrganisationId = new Map<string, string>();
  for (const organisation of organisations) {
    if (organisation.organisme_id)
      organismeIdByOrganisationId.set(organisation._id.toString(), organisation.organisme_id);
  }

  const [utilisateurs, invitations, invitationsArchivees] = await Promise.all([
    usersMigrationDb()
      .aggregate<{ _id: ObjectId; admin: number; last: Date | null; premiere: Date | null }>([
        { $match: { organisation_id: { $in: organisationIds }, account_status: "CONFIRMED" } },
        {
          $project: {
            organisation_id: 1,
            organisation_role: 1,
            last_connection: 1,
            premiere: {
              $min: {
                $filter: {
                  input: {
                    $concatArrays: [
                      { $ifNull: ["$connection_history", []] },
                      { $cond: [{ $ifNull: ["$last_connection", false] }, ["$last_connection"], []] },
                    ],
                  },
                  as: "connexion",
                  cond: { $gte: ["$$connexion", CFA_DEPLOIEMENT_REFERENCE_DATE] },
                },
              },
            },
          },
        },
        {
          $group: {
            _id: "$organisation_id",
            admin: { $max: { $cond: [{ $ne: ["$organisation_role", "member"] }, 1, 0] } },
            last: { $max: "$last_connection" },
            premiere: { $min: "$premiere" },
          },
        },
      ])
      .toArray(),
    invitationsDb()
      .aggregate<{ _id: ObjectId; admin: number; last: Date }>([
        { $match: { organisation_id: { $in: organisationIds } } },
        {
          $group: {
            _id: "$organisation_id",
            admin: { $max: { $cond: [{ $ne: ["$role", "member"] }, 1, 0] } },
            last: { $max: "$created_at" },
          },
        },
      ])
      .toArray(),
    invitationsArchiveDb()
      .aggregate<{ _id: ObjectId; last: Date }>([
        { $match: { organisation_id: { $in: organisationIds } } },
        { $group: { _id: "$organisation_id", last: { $max: "$created_at" } } },
      ])
      .toArray(),
  ]);

  const eligibleIds = new Set(eligibles.map((organisme) => organisme._id.toString()));
  for (const id of organismeIds) {
    facts.set(id.toString(), {
      eligible: eligibleIds.has(id.toString()),
      contactAdmin: false,
      compteConfirme: false,
      derniereConnexion: null,
      derniereActiviteOrganisation: null,
      premiereActiviteDepuisReference: null,
      nbCollaborations: 0,
      premiereCollaboration: null,
      derniereCollaboration: null,
      derniereInvitation: null,
    });
  }

  for (const organisation of organisations) {
    const fact = organisation.organisme_id ? facts.get(organisation.organisme_id) : undefined;
    if (!fact) continue;
    fact.derniereActiviteOrganisation = maxDate(fact.derniereActiviteOrganisation, organisation.derniere_activite);
    if (isSince(organisation.derniere_activite ?? null, CFA_DEPLOIEMENT_REFERENCE_DATE)) {
      fact.premiereActiviteDepuisReference = minDate(
        fact.premiereActiviteDepuisReference,
        organisation.derniere_activite
      );
    }
  }

  const factOfOrganisation = (organisationId: ObjectId) => {
    const organismeId = organismeIdByOrganisationId.get(organisationId.toString());
    return organismeId ? facts.get(organismeId) : undefined;
  };

  for (const utilisateur of utilisateurs) {
    const fact = factOfOrganisation(utilisateur._id);
    if (!fact) continue;
    fact.compteConfirme = true;
    fact.contactAdmin ||= utilisateur.admin === 1;
    fact.derniereConnexion = maxDate(fact.derniereConnexion, utilisateur.last);
    fact.premiereActiviteDepuisReference = minDate(fact.premiereActiviteDepuisReference, utilisateur.premiere);
  }
  for (const invitation of invitations) {
    const fact = factOfOrganisation(invitation._id);
    if (!fact) continue;
    fact.contactAdmin ||= invitation.admin === 1;
    fact.derniereInvitation = maxDate(fact.derniereInvitation, invitation.last);
  }
  for (const invitation of invitationsArchivees) {
    const fact = factOfOrganisation(invitation._id);
    if (fact) fact.derniereInvitation = maxDate(fact.derniereInvitation, invitation.last);
  }
  for (const demande of demandes) {
    const fact = facts.get(demande._id.toString());
    if (!fact) continue;
    fact.contactAdmin = true;
    fact.derniereInvitation = maxDate(fact.derniereInvitation, demande.last);
  }
  for (const invitation of invitationsMl) {
    const fact = facts.get(invitation._id.toString());
    if (fact) fact.derniereInvitation = maxDate(fact.derniereInvitation, invitation.last);
  }
  for (const collaboration of collaborations) {
    const fact = facts.get(collaboration._id.toString());
    if (!fact) continue;
    fact.nbCollaborations = collaboration.nb;
    fact.premiereCollaboration = collaboration.first;
    fact.derniereCollaboration = collaboration.last;
  }

  return facts;
}

/**
 * Emails des contacts « admin » identifiés par CFA : demandes d'activation que la moulinette n'a pas refusées
 * (envoyées ou non), utilisateurs confirmés et invitations en attente, hors rôle « membre ». En minuscules,
 * dédoublonnés et triés. Données nominatives : à n'exposer que dans le périmètre autorisé.
 */
export async function loadCfaContactsAdmin(organismeIds: ObjectId[]): Promise<Map<string, string[]>> {
  if (organismeIds.length === 0) return new Map();

  const [organisations, demandes] = await Promise.all([
    organisationsDb()
      .find(
        { type: "ORGANISME_FORMATION", organisme_id: { $in: organismeIds.map((id) => id.toString()) } },
        { projection: { _id: 1, organisme_id: 1 } }
      )
      .toArray() as Promise<OrganisationCfa[]>,
    demandesActivationCfaDb()
      .find(
        { organisme_id: { $in: organismeIds }, branche: { $ne: "refus" } },
        { projection: { organisme_id: 1, email: 1 } }
      )
      .toArray(),
  ]);

  const organismeIdByOrganisationId = new Map<string, string>();
  for (const organisation of organisations) {
    if (organisation.organisme_id)
      organismeIdByOrganisationId.set(organisation._id.toString(), organisation.organisme_id);
  }
  const organisationIds = organisations.map((organisation) => organisation._id);

  const [utilisateurs, invitations] = await Promise.all([
    usersMigrationDb()
      .find(
        {
          organisation_id: { $in: organisationIds },
          account_status: "CONFIRMED",
          organisation_role: { $ne: "member" },
        },
        { projection: { organisation_id: 1, email: 1 } }
      )
      .toArray(),
    invitationsDb()
      .find(
        { organisation_id: { $in: organisationIds }, role: { $ne: "member" } },
        { projection: { organisation_id: 1, email: 1 } }
      )
      .toArray(),
  ]);

  const emails = new Map<string, Set<string>>();
  const add = (organismeId: string | undefined, email: string | null | undefined) => {
    const adresse = email?.trim().toLowerCase();
    if (!organismeId || !adresse) return;
    const deja = emails.get(organismeId);
    if (deja) deja.add(adresse);
    else emails.set(organismeId, new Set([adresse]));
  };
  for (const { organisation_id, email } of [...utilisateurs, ...invitations]) {
    add(organismeIdByOrganisationId.get(organisation_id.toString()), email);
  }
  for (const { organisme_id, email } of demandes) {
    add(organisme_id?.toString(), email);
  }

  return new Map([...emails].map(([organismeId, adresses]) => [organismeId, [...adresses].sort()]));
}

const loadCfaSegmentationDuTerritoire = async (territoire: CfaTerritoire) => {
  const organismes = await organismesDb()
    .find({ $and: [buildCfaTerritoireMatch(territoire), buildCfaActifMatch()] }, { projection: { _id: 1 } })
    .toArray();
  return loadCfaSegmentationFacts(organismes.map((organisme) => organisme._id));
};

export async function getCfaDeploiementStats(territoire: CfaTerritoire = {}): Promise<ICfaDeploiementStats> {
  const facts = await loadCfaSegmentationDuTerritoire(territoire);
  const now = new Date();
  const stats: ICfaDeploiementStats = { a_acquerir: 0, a_mobiliser: 0, a_completer: 0, a_relancer: 0 };
  for (const fact of facts.values()) {
    const { listes } = classifyCfa(fact, now);
    for (const liste of Object.keys(stats) as CfaListe[]) {
      if (listes[liste]) stats[liste] += 1;
    }
  }
  return stats;
}

/**
 * Funnel d'adoption : estimation ⊇ éligibles ⊇ compte TBA ⊇ ont collaboré. Les variations comparent aux seuls CFA
 * éligibles aujourd'hui, tels qu'ils étaient il y a 30 jours (l'éligibilité elle-même n'a pas d'historique).
 */
export async function getCfaAdoptionStats(territoire: CfaTerritoire = {}): Promise<ICfaAdoptionStats> {
  const facts = await loadCfaSegmentationDuTerritoire(territoire);
  const now = new Date();
  const debutFenetre = subtractDaysUTC(normalizeToUTCDay(now), CFA_ADOPTION_VARIATION_DAYS);

  let eligibles = 0;
  let avecCompte = 0;
  let avecCompteDebut = 0;
  let avecCollaboration = 0;
  let avecCollaborationDebut = 0;
  for (const fact of facts.values()) {
    if (!fact.eligible) continue;
    eligibles += 1;
    const { connecte, aCollabore } = classifyCfa(fact, now);
    if (connecte || aCollabore) avecCompte += 1;
    if (aCollabore) avecCollaboration += 1;
    if (avaitCompteTba(fact, debutFenetre)) avecCompteDebut += 1;
    if (avaitCollabore(fact, debutFenetre)) avecCollaborationDebut += 1;
  }

  return {
    estimation: facts.size,
    eligibles,
    avec_compte: { current: avecCompte, variation: avecCompte - avecCompteDebut },
    avec_collaboration: { current: avecCollaboration, variation: avecCollaboration - avecCollaborationDebut },
  };
}
