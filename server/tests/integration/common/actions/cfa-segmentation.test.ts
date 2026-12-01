import { ObjectId } from "bson";
import { NATURE_ORGANISME_DE_FORMATION } from "shared/constants";
import { STATUT_PRESENCE_REFERENTIEL } from "shared/constants/organisme";
import type { IDemandeActivationCfa, StatutDemandeActivation } from "shared/models/data/demandesActivationCfa.model";
import type { IEffectif } from "shared/models/data/effectifs.model";
import type { IInvitation } from "shared/models/data/invitations.model";
import type { IMissionLocaleCfaInvitation } from "shared/models/data/missionLocaleCfaInvitations.model";
import type { CfaListe } from "shared/models/data/nationalStats.model";
import type { IOrganisme } from "shared/models/data/organismes.model";
import type { IUsersMigration } from "shared/models/data/usersMigration.model";
import { generateMissionLocaleEffectifFixture } from "shared/models/fixtures/missionLocaleEffectif.fixture";
import { generateOrganismeFixture } from "shared/models/fixtures/organisme.fixture";
import { getActiveAnneesScolaires } from "shared/utils/anneeScolaire";
import { describe, expect, it } from "vitest";

import { listCfaEtablissements } from "@/common/actions/cfa/cfa-etablissements.actions";
import {
  getCfaAdoptionStats,
  getCfaDeploiementStats,
  loadCfaContactsAdmin,
  loadCfaSegmentationFacts,
} from "@/common/actions/cfa/cfa-segmentation.actions";
import {
  demandesActivationCfaDb,
  effectifsDb,
  invitationsArchiveDb,
  invitationsDb,
  missionLocaleCfaInvitationsDb,
  missionLocaleEffectifsDb,
  organisationsDb,
  organismesDb,
  usersMigrationDb,
} from "@/common/model/collections";
import { useMongo } from "@tests/jest/setupMongo";
import { insererOrganisationCfa } from "@tests/utils/comptesCfa";
import { testDoc } from "@tests/utils/testUtils";

useMongo();

const [anneeCourante] = getActiveAnneesScolaires(new Date());
const date = (iso: string) => new Date(iso);

let compteurSiret = 0;

async function insererCfa(overrides: Partial<IOrganisme> = {}, { eligible = true } = {}) {
  compteurSiret += 1;
  const organisme = generateOrganismeFixture({
    siret: `1300279230${String(compteurSiret).padStart(4, "0")}`,
    uai: `016${String(compteurSiret).padStart(4, "0")}A`,
    nature: eligible ? NATURE_ORGANISME_DE_FORMATION.FORMATEUR : NATURE_ORGANISME_DE_FORMATION.RESPONSABLE,
    est_dans_le_referentiel: STATUT_PRESENCE_REFERENTIEL.PRESENT,
    adresse: { region: "75", departement: "33" } as IOrganisme["adresse"],
    formations_count: 1,
    ...overrides,
  });
  await organismesDb().insertOne(organisme, { bypassDocumentValidation: true });
  await effectifsDb().insertOne(
    testDoc<IEffectif>({ _id: new ObjectId(), organisme_id: organisme._id, annee_scolaire: anneeCourante }),
    { bypassDocumentValidation: true }
  );
  const organisationId = await insererOrganisationCfa(organisme._id);
  return { organisme, organisationId };
}

async function insererUtilisateur(organisationId: ObjectId, overrides: Partial<IUsersMigration> = {}) {
  await usersMigrationDb().insertOne(
    testDoc<IUsersMigration>({
      email: `${new ObjectId().toHexString()}@cfa.fr`,
      organisation_id: organisationId,
      account_status: "CONFIRMED",
      ...overrides,
    }),
    { bypassDocumentValidation: true }
  );
}

const insererInvitation = (organisationId: ObjectId, created_at: Date, role?: IInvitation["role"]) =>
  invitationsDb().insertOne(
    testDoc<IInvitation>({
      email: "invite@cfa.fr",
      token: new ObjectId().toHexString(),
      organisation_id: organisationId,
      author_id: new ObjectId(),
      created_at,
      ...(role ? { role } : {}),
    }),
    { bypassDocumentValidation: true }
  );

const insererDemande = (
  organismeId: ObjectId,
  statut: StatutDemandeActivation,
  envoyee_at: Date | null,
  overrides: Partial<IDemandeActivationCfa> = {}
) =>
  demandesActivationCfaDb().insertOne(
    testDoc<IDemandeActivationCfa>({
      organisme_id: organismeId,
      statut,
      envoyee_at,
      email: "demande@cfa.fr",
      branche: "activation",
      branche_envoyee: envoyee_at ? "activation" : null,
      ...overrides,
    }),
    { bypassDocumentValidation: true }
  );

const REFUS = { branche: "refus", branche_envoyee: "refus" } as const;

async function insererCollaboration(organismeId: ObjectId, accConjointAt: Date, overrides = {}) {
  const base = generateMissionLocaleEffectifFixture({
    organisme_id: organismeId,
    created_at: date("2026-01-10T00:00:00.000Z"),
    reponse_at: new Date(),
    acc_conjoint: true,
    ...overrides,
  });
  await missionLocaleEffectifsDb().insertOne(
    {
      ...base,
      organisme_data: { ...base.organisme_data!, acc_conjoint_at: accConjointAt },
    } as typeof base,
    { bypassDocumentValidation: true }
  );
}

const faitsDe = async (organisme: IOrganisme) =>
  (await loadCfaSegmentationFacts([organisme._id])).get(organisme._id.toString())!;

describe("loadCfaSegmentationFacts", () => {
  it("renvoie des valeurs neutres pour un CFA sans compte, invitation ni collaboration", async () => {
    const { organisme } = await insererCfa();

    expect(await faitsDe(organisme)).toEqual({
      eligible: true,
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
  });

  it("marque non éligible un CFA de nature « responsable »", async () => {
    const { organisme } = await insererCfa({}, { eligible: false });

    expect((await faitsDe(organisme)).eligible).toBe(false);
  });

  describe("contact admin", () => {
    it("retient un compte confirmé sans rôle renseigné et sa dernière connexion", async () => {
      const { organisme, organisationId } = await insererCfa();
      await insererUtilisateur(organisationId, { last_connection: date("2026-10-02T08:00:00.000Z") });
      await insererUtilisateur(organisationId, { last_connection: date("2026-11-20T08:00:00.000Z") });

      const faits = await faitsDe(organisme);
      expect(faits.contactAdmin).toBe(true);
      expect(faits.compteConfirme).toBe(true);
      expect(faits.derniereConnexion).toEqual(date("2026-11-20T08:00:00.000Z"));
    });

    it("retient un compte confirmé de rôle admin", async () => {
      const { organisme, organisationId } = await insererCfa();
      await insererUtilisateur(organisationId, { organisation_role: "admin" });

      expect((await faitsDe(organisme)).contactAdmin).toBe(true);
    });

    it("n'est pas un contact admin quand seuls des membres ont un compte, mais le compte est confirmé", async () => {
      const { organisme, organisationId } = await insererCfa();
      await insererUtilisateur(organisationId, { organisation_role: "member" });

      const faits = await faitsDe(organisme);
      expect(faits.contactAdmin).toBe(false);
      expect(faits.compteConfirme).toBe(true);
    });

    it("ignore un compte non confirmé", async () => {
      const { organisme, organisationId } = await insererCfa();
      await insererUtilisateur(organisationId, { account_status: "PENDING_EMAIL_VALIDATION" });

      const faits = await faitsDe(organisme);
      expect(faits.contactAdmin).toBe(false);
      expect(faits.compteConfirme).toBe(false);
    });

    it("retient une invitation sans rôle ou admin, mais pas une invitation de membre", async () => {
      const sansRole = await insererCfa();
      await insererInvitation(sansRole.organisationId, date("2026-10-01T00:00:00.000Z"));
      const admin = await insererCfa();
      await insererInvitation(admin.organisationId, date("2026-10-01T00:00:00.000Z"), "admin");
      const membre = await insererCfa();
      await insererInvitation(membre.organisationId, date("2026-10-01T00:00:00.000Z"), "member");

      expect((await faitsDe(sansRole.organisme)).contactAdmin).toBe(true);
      expect((await faitsDe(admin.organisme)).contactAdmin).toBe(true);
      const faitsMembre = await faitsDe(membre.organisme);
      expect(faitsMembre.contactAdmin).toBe(false);
      expect(faitsMembre.derniereInvitation).toEqual(date("2026-10-01T00:00:00.000Z"));
    });

    it("retient une demande d'activation non refusée, envoyée ou non, et ne date l'invitation que d'un envoi réel", async () => {
      const envoyee = await insererCfa();
      await insererDemande(envoyee.organisme._id, "envoyee", date("2026-10-05T00:00:00.000Z"));
      const expiree = await insererCfa();
      await insererDemande(expiree.organisme._id, "invitation_expiree", date("2026-10-06T00:00:00.000Z"));
      const echec = await insererCfa();
      await insererDemande(echec.organisme._id, "echec", date("2026-10-07T00:00:00.000Z"));
      const pret = await insererCfa();
      await insererDemande(pret.organisme._id, "pret", null);

      expect(await faitsDe(envoyee.organisme)).toMatchObject({
        contactAdmin: true,
        derniereInvitation: date("2026-10-05T00:00:00.000Z"),
      });
      expect(await faitsDe(expiree.organisme)).toMatchObject({
        contactAdmin: true,
        derniereInvitation: date("2026-10-06T00:00:00.000Z"),
      });
      expect(await faitsDe(echec.organisme)).toMatchObject({ contactAdmin: true, derniereInvitation: null });
      expect(await faitsDe(pret.organisme)).toMatchObject({ contactAdmin: true, derniereInvitation: null });
    });

    it("écarte une demande refusée par la moulinette, même quand un mail de refus a été envoyé", async () => {
      const refusee = await insererCfa();
      await insererDemande(refusee.organisme._id, "pret", null, { branche: "refus", branche_envoyee: null });
      const refuseeEtMailee = await insererCfa();
      await insererDemande(refuseeEtMailee.organisme._id, "envoyee", date("2026-10-05T00:00:00.000Z"), REFUS);

      expect(await faitsDe(refusee.organisme)).toMatchObject({ contactAdmin: false, derniereInvitation: null });
      expect(await faitsDe(refuseeEtMailee.organisme)).toMatchObject({
        contactAdmin: false,
        derniereInvitation: null,
      });
    });

    it("retient une demande refusée puis corrigée, sans compter le mail de refus comme une invitation", async () => {
      const { organisme } = await insererCfa();
      await insererDemande(organisme._id, "envoyee", date("2026-10-05T00:00:00.000Z"), {
        branche: "activation",
        branche_envoyee: "refus",
      });

      expect(await faitsDe(organisme)).toMatchObject({ contactAdmin: true, derniereInvitation: null });
    });
  });

  describe("première activité depuis le 20/09/2026", () => {
    it("retient la plus ancienne connexion de l'historique postérieure au 20/09, pas les plus anciennes", async () => {
      const { organisme, organisationId } = await insererCfa();
      await insererUtilisateur(organisationId, {
        connection_history: [
          date("2026-08-01T00:00:00.000Z"),
          date("2026-10-05T00:00:00.000Z"),
          date("2026-11-10T00:00:00.000Z"),
        ],
        last_connection: date("2026-11-10T00:00:00.000Z"),
      });

      expect((await faitsDe(organisme)).premiereActiviteDepuisReference).toEqual(date("2026-10-05T00:00:00.000Z"));
    });

    it("n'en retient aucune quand toutes les connexions précèdent le 20/09", async () => {
      const { organisme, organisationId } = await insererCfa();
      await insererUtilisateur(organisationId, {
        connection_history: [date("2026-06-01T00:00:00.000Z")],
        last_connection: date("2026-08-01T00:00:00.000Z"),
      });

      expect((await faitsDe(organisme)).premiereActiviteDepuisReference).toBeNull();
    });

    it("compte la dernière connexion même sans historique, et l'activité enregistrée sur l'organisation", async () => {
      const { organisme, organisationId } = await insererCfa();
      await insererUtilisateur(organisationId, { last_connection: date("2026-10-20T00:00:00.000Z") });
      await organisationsDb().updateOne(
        { _id: organisationId },
        { $set: { derniere_activite: date("2026-10-01T00:00:00.000Z") } },
        { bypassDocumentValidation: true }
      );

      const faits = await faitsDe(organisme);
      expect(faits.premiereActiviteDepuisReference).toEqual(date("2026-10-01T00:00:00.000Z"));
      expect(faits.derniereActiviteOrganisation).toEqual(date("2026-10-01T00:00:00.000Z"));
    });
  });

  describe("dernière invitation", () => {
    it("prend la plus récente entre invitations, archives, demandes d'activation et invitations d'une Mission Locale", async () => {
      const { organisme, organisationId } = await insererCfa();
      await insererInvitation(organisationId, date("2026-08-01T00:00:00.000Z"));
      await invitationsArchiveDb().insertOne(
        {
          _id: new ObjectId(),
          token: "t",
          email: "archive@cfa.fr",
          organisation_id: organisationId,
          author_id: new ObjectId(),
          created_at: date("2026-09-01T00:00:00.000Z"),
        },
        { bypassDocumentValidation: true }
      );
      await insererDemande(organisme._id, "envoyee", date("2026-10-01T00:00:00.000Z"));
      await missionLocaleCfaInvitationsDb().insertOne(
        testDoc<IMissionLocaleCfaInvitation>({
          mission_locale_id: new ObjectId(),
          author_id: new ObjectId(),
          organisme_id: organisme._id,
          organisation_id: organisationId,
          siret: organisme.siret,
          destinataires: [],
          created_at: date("2026-10-20T00:00:00.000Z"),
        }),
        { bypassDocumentValidation: true }
      );

      expect((await faitsDe(organisme)).derniereInvitation).toEqual(date("2026-10-20T00:00:00.000Z"));
    });

    it("compte une invitation d'une Mission Locale sans en faire un contact admin", async () => {
      const { organisme, organisationId } = await insererCfa();
      await missionLocaleCfaInvitationsDb().insertOne(
        testDoc<IMissionLocaleCfaInvitation>({
          mission_locale_id: new ObjectId(),
          author_id: new ObjectId(),
          organisme_id: organisme._id,
          organisation_id: organisationId,
          siret: organisme.siret,
          destinataires: [],
          created_at: date("2026-10-20T00:00:00.000Z"),
        }),
        { bypassDocumentValidation: true }
      );

      expect(await faitsDe(organisme)).toMatchObject({
        contactAdmin: false,
        derniereInvitation: date("2026-10-20T00:00:00.000Z"),
      });
    });
  });

  describe("collaborations", () => {
    it("compte les dossiers envoyés et date la dernière collaboration à l'envoi, pas à la dernière modification", async () => {
      const { organisme } = await insererCfa();
      await insererCollaboration(organisme._id, date("2026-10-01T00:00:00.000Z"), {
        reponse_at: date("2026-11-25T00:00:00.000Z"),
      });
      await insererCollaboration(organisme._id, date("2026-11-10T00:00:00.000Z"), {
        reponse_at: date("2026-11-11T00:00:00.000Z"),
      });

      expect(await faitsDe(organisme)).toMatchObject({
        nbCollaborations: 2,
        premiereCollaboration: date("2026-10-01T00:00:00.000Z"),
        derniereCollaboration: date("2026-11-10T00:00:00.000Z"),
      });
    });

    it("ignore les dossiers supprimés et ceux que le CFA n'a pas envoyés", async () => {
      const { organisme } = await insererCfa();
      await insererCollaboration(organisme._id, date("2026-10-01T00:00:00.000Z"), { soft_deleted: true });
      await insererCollaboration(organisme._id, date("2026-10-02T00:00:00.000Z"), { acc_conjoint: false });

      expect(await faitsDe(organisme)).toMatchObject({ nbCollaborations: 0, derniereCollaboration: null });
    });
  });
});

describe("getCfaDeploiementStats", () => {
  it("compte chaque liste du territoire, un CFA pouvant figurer dans plusieurs", async () => {
    const aAcquerir = await insererCfa();
    await insererUtilisateur(aAcquerir.organisationId, { last_connection: date("2026-08-01T00:00:00.000Z") });

    const aMobiliser = await insererCfa();
    await insererUtilisateur(aMobiliser.organisationId, { last_connection: new Date() });

    const aCompleter = await insererCfa();
    expect(aCompleter.organisme._id).toBeDefined();

    const aRelancer = await insererCfa();
    await insererUtilisateur(aRelancer.organisationId, { last_connection: new Date() });
    await insererCollaboration(aRelancer.organisme._id, date("2026-09-25T00:00:00.000Z"));

    await insererCfa({}, { eligible: false });

    expect(await getCfaDeploiementStats({ regions: ["75"] })).toEqual({
      a_acquerir: 1,
      a_mobiliser: 1,
      a_completer: 1,
      a_relancer: 1,
    });
  });

  it("limite le calcul au territoire demandé", async () => {
    const dansLaRegion = await insererCfa();
    await insererUtilisateur(dansLaRegion.organisationId, { last_connection: date("2026-08-01T00:00:00.000Z") });
    const ailleurs = await insererCfa({ adresse: { region: "11", departement: "75" } as IOrganisme["adresse"] });
    await insererUtilisateur(ailleurs.organisationId, { last_connection: date("2026-08-01T00:00:00.000Z") });

    expect((await getCfaDeploiementStats({ regions: ["75"] })).a_acquerir).toBe(1);
    expect((await getCfaDeploiementStats({ departements: ["75"] })).a_acquerir).toBe(1);
    expect((await getCfaDeploiementStats({})).a_acquerir).toBe(2);
  });
});

describe("getCfaAdoptionStats", () => {
  const jours = (nombre: number) => new Date(Date.now() - nombre * 24 * 60 * 60 * 1000);

  it("imbrique estimation, éligibles, compte TBA et collaboration, avec la variation absolue des 30 derniers jours", async () => {
    // connecté depuis plus de 30 jours : déjà un compte TBA au début de la fenêtre
    const ancienneConnexion = await insererCfa();
    await insererUtilisateur(ancienneConnexion.organisationId, {
      connection_history: [jours(45), jours(2)],
      last_connection: jours(2),
    });
    // première connexion récente : nouveau compte TBA sur la fenêtre
    const nouvelleConnexion = await insererCfa();
    await insererUtilisateur(nouvelleConnexion.organisationId, {
      connection_history: [jours(5)],
      last_connection: jours(5),
    });
    // a collaboré il y a plus de 30 jours : compte TBA et collaboration déjà acquis
    const ancienneCollab = await insererCfa();
    await insererCollaboration(ancienneCollab.organisme._id, jours(40));
    // première collaboration récente : nouveau compte TBA et nouvelle collaboration
    const nouvelleCollab = await insererCfa();
    await insererCollaboration(nouvelleCollab.organisme._id, jours(10));
    // éligible sans rien d'autre
    await insererCfa();
    // non éligible : compte dans l'estimation seulement, même avec des activités
    const nonEligible = await insererCfa({}, { eligible: false });
    await insererUtilisateur(nonEligible.organisationId, { last_connection: jours(2) });
    await insererCollaboration(nonEligible.organisme._id, jours(3));
    // autre région
    await insererCfa({ adresse: { region: "11", departement: "75" } as IOrganisme["adresse"] });

    expect(await getCfaAdoptionStats({ regions: ["75"] })).toEqual({
      estimation: 6,
      eligibles: 5,
      avec_compte: { current: 4, variation: 2 },
      avec_collaboration: { current: 2, variation: 1 },
    });
  });

  it("ne compte qu'une fois un CFA qui s'est connecté et a collaboré", async () => {
    const { organisme, organisationId } = await insererCfa();
    await insererUtilisateur(organisationId, { connection_history: [jours(3)], last_connection: jours(3) });
    await insererCollaboration(organisme._id, jours(2));
    await insererCollaboration(organisme._id, jours(1));

    expect(await getCfaAdoptionStats({ regions: ["75"] })).toMatchObject({
      eligibles: 1,
      avec_compte: { current: 1, variation: 1 },
      avec_collaboration: { current: 1, variation: 1 },
    });
  });

  it("renvoie des zéros pour un territoire sans CFA", async () => {
    expect(await getCfaAdoptionStats({ regions: ["99"] })).toEqual({
      estimation: 0,
      eligibles: 0,
      avec_compte: { current: 0, variation: 0 },
      avec_collaboration: { current: 0, variation: 0 },
    });
  });
});

describe("loadCfaContactsAdmin", () => {
  const contactsDe = async (organisme: IOrganisme) =>
    (await loadCfaContactsAdmin([organisme._id])).get(organisme._id.toString());

  it("réunit les comptes confirmés, les invitations et les demandes envoyées, en minuscules, sans doublon et triés", async () => {
    const { organisme, organisationId } = await insererCfa();
    await insererUtilisateur(organisationId, { email: "Zoe.Admin@cfa.fr", organisation_role: "admin" });
    await insererUtilisateur(organisationId, { email: "sans.role@cfa.fr" });
    await insererInvitation(organisationId, date("2026-10-01T00:00:00.000Z"), "admin");
    await insererDemande(organisme._id, "envoyee", date("2026-10-05T00:00:00.000Z"));
    await insererDemande(organisme._id, "invitation_expiree", date("2026-10-06T00:00:00.000Z"));
    await demandesActivationCfaDb().updateOne(
      { statut: "invitation_expiree" },
      { $set: { email: "ZOE.admin@cfa.fr" } },
      { bypassDocumentValidation: true }
    );

    expect(await contactsDe(organisme)).toEqual([
      "demande@cfa.fr",
      "invite@cfa.fr",
      "sans.role@cfa.fr",
      "zoe.admin@cfa.fr",
    ]);
  });

  it("retient les demandes non refusées même non envoyées ou en échec", async () => {
    const { organisme } = await insererCfa();
    await insererDemande(organisme._id, "pret", null, { email: "pret@cfa.fr" });
    await insererDemande(organisme._id, "echec", date("2026-10-07T00:00:00.000Z"), { email: "echec@cfa.fr" });

    expect(await contactsDe(organisme)).toEqual(["echec@cfa.fr", "pret@cfa.fr"]);
  });

  it("écarte les membres, les comptes non confirmés, les invitations de membre et les demandes refusées", async () => {
    const { organisme, organisationId } = await insererCfa();
    await insererUtilisateur(organisationId, { email: "membre@cfa.fr", organisation_role: "member" });
    await insererUtilisateur(organisationId, { email: "attente@cfa.fr", account_status: "PENDING_EMAIL_VALIDATION" });
    await insererInvitation(organisationId, date("2026-10-01T00:00:00.000Z"), "member");
    await insererDemande(organisme._id, "envoyee", date("2026-10-07T00:00:00.000Z"), REFUS);
    await insererDemande(organisme._id, "pret", null, { branche: "refus", branche_envoyee: null, email: "r@cfa.fr" });

    expect(await contactsDe(organisme)).toBeUndefined();
  });

  it("garde les contacts de chaque CFA séparés", async () => {
    const premier = await insererCfa();
    const second = await insererCfa();
    await insererUtilisateur(premier.organisationId, { email: "premier@cfa.fr" });
    await insererUtilisateur(second.organisationId, { email: "second@cfa.fr" });

    const contacts = await loadCfaContactsAdmin([premier.organisme._id, second.organisme._id]);
    expect(contacts.get(premier.organisme._id.toString())).toEqual(["premier@cfa.fr"]);
    expect(contacts.get(second.organisme._id.toString())).toEqual(["second@cfa.fr"]);
  });
});

describe("listCfaEtablissements", () => {
  const lister = (overrides: Partial<Parameters<typeof listCfaEtablissements>[0]> = {}) =>
    listCfaEtablissements({ regions: ["75"], sortBy: "activite", sortOrder: "desc", ...overrides });
  const nomsDe = (rows: Array<{ id: string }>, organismes: IOrganisme[]) =>
    rows.map((row) => organismes.find((organisme) => organisme._id.toString() === row.id)?.enseigne);

  it("qualifie l'éligibilité : oui avec un contact admin, à compléter sans contact, non pour un CFA inéligible", async () => {
    const oui = await insererCfa();
    await insererUtilisateur(oui.organisationId);
    const aCompleter = await insererCfa();
    const non = await insererCfa({}, { eligible: false });

    const rows = await lister();
    const eligibiliteDe = (organisme: IOrganisme) =>
      rows.find((row) => row.id === organisme._id.toString())?.eligible_collab;

    expect(eligibiliteDe(oui.organisme)).toBe("oui");
    expect(eligibiliteDe(aCompleter.organisme)).toBe("a_completer");
    expect(eligibiliteDe(non.organisme)).toBe("non");
  });

  it("donne un compte TBA aux CFA connectés depuis le 20/09/2026 ou qui ont déjà collaboré, pas aux autres", async () => {
    const recent = await insererCfa();
    await insererUtilisateur(recent.organisationId, { last_connection: date("2026-10-15T00:00:00.000Z") });
    const ancien = await insererCfa();
    await insererUtilisateur(ancien.organisationId, { last_connection: date("2026-08-15T00:00:00.000Z") });
    const collaborateur = await insererCfa();
    await insererCollaboration(collaborateur.organisme._id, date("2026-03-01T00:00:00.000Z"));
    const inactif = await insererCfa();

    const rows = await lister();
    const compteDe = (organisme: IOrganisme) => rows.find((row) => row.id === organisme._id.toString())?.compte_tba;

    expect(compteDe(recent.organisme)).toBe(true);
    expect(compteDe(ancien.organisme)).toBe(false);
    expect(compteDe(collaborateur.organisme)).toBe(true);
    expect(compteDe(inactif.organisme)).toBe(false);
    expect(rows.find((row) => row.id === collaborateur.organisme._id.toString())?.nb_collaborations).toBe(1);
  });

  it("filtre « utilisateur TBA » sur ce même compte TBA", async () => {
    const recent = await insererCfa();
    await insererUtilisateur(recent.organisationId, { last_connection: date("2026-10-15T00:00:00.000Z") });
    const inactif = await insererCfa();

    const avec = await lister({ utilisateur: true });
    const sans = await lister({ utilisateur: false });

    expect(avec.map((row) => row.id)).toEqual([recent.organisme._id.toString()]);
    expect(sans.map((row) => row.id)).toEqual([inactif.organisme._id.toString()]);
  });

  it("trie par dernière activité décroissante par défaut et repousse les CFA sans activité en fin de liste", async () => {
    const organismes: IOrganisme[] = [];
    const creer = async (enseigne: string, derniereConnexion?: Date) => {
      const { organisme, organisationId } = await insererCfa({ enseigne });
      organismes.push(organisme);
      if (derniereConnexion) await insererUtilisateur(organisationId, { last_connection: derniereConnexion });
    };
    await creer("Ancien", date("2026-05-01T00:00:00.000Z"));
    await creer("Aucune");
    await creer("Récent", date("2026-11-01T00:00:00.000Z"));

    expect(nomsDe(await lister(), organismes)).toEqual(["Récent", "Ancien", "Aucune"]);
    expect(nomsDe(await lister({ sortOrder: "asc" }), organismes)).toEqual(["Ancien", "Récent", "Aucune"]);
  });

  it("restreint aux CFA d'une liste de déploiement, avec autant de lignes que la carte correspondante", async () => {
    const organismes: IOrganisme[] = [];
    const creer = async (enseigne: string, eligible = true) => {
      const cfa = await insererCfa({ enseigne }, { eligible });
      organismes.push(cfa.organisme);
      return cfa;
    };
    const aAcquerir = await creer("À acquérir");
    await insererUtilisateur(aAcquerir.organisationId, { last_connection: date("2026-08-01T00:00:00.000Z") });
    const aMobiliser = await creer("À mobiliser");
    await insererUtilisateur(aMobiliser.organisationId, { last_connection: date("2026-10-15T00:00:00.000Z") });
    await creer("À compléter");
    const aRelancer = await creer("À relancer");
    await insererInvitation(aRelancer.organisationId, date("2026-09-01T00:00:00.000Z"));
    await creer("Inéligible", false);

    const stats = await getCfaDeploiementStats({ regions: ["75"] });
    const noms = async (liste: CfaListe) => {
      const rows = await lister({ liste, sortBy: "nom", sortOrder: "asc" });
      expect(rows).toHaveLength(stats[liste]);
      return nomsDe(rows, organismes);
    };

    expect(await noms("a_acquerir")).toEqual(["À acquérir", "À relancer"]);
    expect(await noms("a_mobiliser")).toEqual(["À mobiliser"]);
    expect(await noms("a_completer")).toEqual(["À compléter"]);
    expect(await noms("a_relancer")).toEqual(["À relancer"]);
    expect(await lister()).toHaveLength(5);
  });

  it("trie par éligibilité : oui, à compléter, puis non", async () => {
    const organismes: IOrganisme[] = [];
    const non = await insererCfa({ enseigne: "Non" }, { eligible: false });
    const aCompleter = await insererCfa({ enseigne: "À compléter" });
    const oui = await insererCfa({ enseigne: "Oui" });
    await insererUtilisateur(oui.organisationId);
    organismes.push(non.organisme, aCompleter.organisme, oui.organisme);

    expect(nomsDe(await lister({ sortBy: "eligible", sortOrder: "desc" }), organismes)).toEqual([
      "Oui",
      "À compléter",
      "Non",
    ]);
    expect(nomsDe(await lister({ sortBy: "eligible", sortOrder: "asc" }), organismes)).toEqual([
      "Non",
      "À compléter",
      "Oui",
    ]);
  });
});
