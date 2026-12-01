import type { ObjectId } from "bson";
import type { Document } from "mongodb";
import type { IWebinaireAVenir } from "shared/models/data/nationalStats.model";
import { getOrganisationLabel } from "shared/models/data/organisations.model";

import type { CfaTerritoire } from "@/common/actions/cfa/cfa-stats.actions";
import { organisationsDb, usersMigrationDb, webinairesDb } from "@/common/model/collections";

/** « Alexandra.D » : prénom et initiale du nom, comme dans l'en-tête de l'application. */
const nomCourt = (prenom?: string | null, nom?: string | null) => {
  const prenomAffiche = prenom ? `${prenom.charAt(0).toUpperCase()}${prenom.slice(1)}` : "";
  const initiale = nom?.charAt(0).toUpperCase() ?? "";
  return [prenomAffiche, initiale].filter(Boolean).join(".") || "Un agent";
};

/**
 * Webinaires à venir auxquels chaque CFA est invité, du plus proche au plus lointain. Chaque webinaire porte son
 * organisateur (« Alexandra.D ») et son organisation (« DDETS Gironde »).
 */
export async function listWebinairesAVenirParCfa(
  organismeIds: ObjectId[],
  now: Date = new Date()
): Promise<Map<string, IWebinaireAVenir[]>> {
  const parCfa = new Map<string, IWebinaireAVenir[]>();
  if (organismeIds.length === 0) return parCfa;

  const webinaires = await webinairesDb()
    .find(
      { "cfa_invites.organisme_id": { $in: organismeIds }, date_debut: { $gte: now } },
      { projection: { date_debut: 1, organisateur: 1, "cfa_invites.organisme_id": 1 } }
    )
    .sort({ date_debut: 1 })
    .toArray();
  if (webinaires.length === 0) return parCfa;

  const [utilisateurs, organisations] = await Promise.all([
    usersMigrationDb()
      .find(
        { _id: { $in: webinaires.map((webinaire) => webinaire.organisateur.user_id) } },
        { projection: { prenom: 1, nom: 1 } }
      )
      .toArray(),
    organisationsDb()
      .find({ _id: { $in: webinaires.map((webinaire) => webinaire.organisateur.organisation_id) } })
      .toArray(),
  ]);
  const utilisateurParId = new Map(utilisateurs.map((utilisateur) => [utilisateur._id.toString(), utilisateur]));
  const organisationParId = new Map(organisations.map((organisation) => [organisation._id.toString(), organisation]));

  const demandes = new Set(organismeIds.map((id) => id.toString()));
  for (const webinaire of webinaires) {
    const utilisateur = utilisateurParId.get(webinaire.organisateur.user_id.toString());
    const organisation = organisationParId.get(webinaire.organisateur.organisation_id.toString());
    const resume: IWebinaireAVenir = {
      id: webinaire._id.toString(),
      date_debut: webinaire.date_debut,
      organisateur: nomCourt(utilisateur?.prenom, utilisateur?.nom),
      organisation: organisation ? getOrganisationLabel(organisation) : "Organisation inconnue",
    };
    for (const { organisme_id } of webinaire.cfa_invites) {
      const id = organisme_id.toString();
      if (!demandes.has(id)) continue;
      const deja = parCfa.get(id);
      if (deja) deja.push(resume);
      else parCfa.set(id, [resume]);
    }
  }
  return parCfa;
}

/**
 * Webinaires à venir du territoire : ceux d'un département quand le périmètre en désigne un, sinon ceux de la
 * région (départements compris). Sans périmètre, tous.
 */
export function countWebinairesAVenir({ regions, departements }: CfaTerritoire = {}, now: Date = new Date()) {
  const match: Document = { date_debut: { $gte: now } };
  if (departements?.length) match["territoire.departement"] = { $in: departements };
  else if (regions?.length) match["territoire.region"] = { $in: regions };
  return webinairesDb().countDocuments(match);
}
