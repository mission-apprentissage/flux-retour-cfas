import type { ObjectId } from "bson";
import { CFA_DEPLOIEMENT_REFERENCE_DATE, CFA_RELANCE_DELAI_DAYS } from "shared/constants/collaboration";
import type { CfaListe, ICfaDeploiementStats } from "shared/models/data/nationalStats.model";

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
  /** Utilisateur confirmé (admin ou sans rôle), invitation ou demande d'activation envoyée : le compte TBA n'est pas requis. */
  contactAdmin: boolean;
  compteConfirme: boolean;
  derniereConnexion: Date | null;
  derniereActiviteOrganisation: Date | null;
  nbCollaborations: number;
  /** Date d'envoi du dernier dossier (`acc_conjoint_at`), qui ne bouge pas quand le dossier est modifié ensuite. */
  derniereCollaboration: Date | null;
  derniereInvitation: Date | null;
}

export type CfaEligibilite = "oui" | "non" | "a_completer";

export interface ICfaClassification {
  eligibilite: CfaEligibilite;
  connecte: boolean;
  aCollabore: boolean;
  listes: Record<CfaListe, boolean>;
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
  };
}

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
      .aggregate<{ _id: ObjectId; nb: number; last: Date | null }>([
        { $match: buildDossierEnvoyeMatch(new Date(), organismeIds, null) },
        {
          $group: {
            _id: "$effectif_snapshot.organisme_id",
            nb: { $sum: 1 },
            last: { $max: "$organisme_data.acc_conjoint_at" },
          },
        },
      ])
      .toArray(),
    demandesActivationCfaDb()
      .aggregate<{ _id: ObjectId; last: Date | null }>([
        { $match: { organisme_id: { $in: organismeIds }, statut: { $in: ["envoyee", "invitation_expiree"] } } },
        { $group: { _id: "$organisme_id", last: { $max: "$envoyee_at" } } },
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
      .aggregate<{ _id: ObjectId; admin: number; last: Date | null }>([
        { $match: { organisation_id: { $in: organisationIds }, account_status: "CONFIRMED" } },
        {
          $group: {
            _id: "$organisation_id",
            admin: { $max: { $cond: [{ $ne: ["$organisation_role", "member"] }, 1, 0] } },
            last: { $max: "$last_connection" },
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
      nbCollaborations: 0,
      derniereCollaboration: null,
      derniereInvitation: null,
    });
  }

  for (const organisation of organisations) {
    const fact = organisation.organisme_id ? facts.get(organisation.organisme_id) : undefined;
    if (fact)
      fact.derniereActiviteOrganisation = maxDate(fact.derniereActiviteOrganisation, organisation.derniere_activite);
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
    fact.derniereCollaboration = collaboration.last;
  }

  return facts;
}

export async function getCfaDeploiementStats(territoire: CfaTerritoire = {}): Promise<ICfaDeploiementStats> {
  const organismes = await organismesDb()
    .find({ $and: [buildCfaTerritoireMatch(territoire), buildCfaActifMatch()] }, { projection: { _id: 1 } })
    .toArray();

  const facts = await loadCfaSegmentationFacts(organismes.map((organisme) => organisme._id));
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
