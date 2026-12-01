import { ObjectId } from "bson";
import { NATURE_ORGANISME_DE_FORMATION } from "shared/constants";
import { STATUT_PRESENCE_REFERENTIEL } from "shared/constants/organisme";
import type { IDemandeActivationCfa, StatutDemandeActivation } from "shared/models/data/demandesActivationCfa.model";
import type { IEffectif } from "shared/models/data/effectifs.model";
import type { IInvitation } from "shared/models/data/invitations.model";
import type { IMissionLocaleCfaInvitation } from "shared/models/data/missionLocaleCfaInvitations.model";
import type { IOrganisme } from "shared/models/data/organismes.model";
import type { IUsersMigration } from "shared/models/data/usersMigration.model";
import { generateMissionLocaleEffectifFixture } from "shared/models/fixtures/missionLocaleEffectif.fixture";
import { generateOrganismeFixture } from "shared/models/fixtures/organisme.fixture";
import { getActiveAnneesScolaires } from "shared/utils/anneeScolaire";
import { describe, expect, it } from "vitest";

import { getCfaDeploiementStats, loadCfaSegmentationFacts } from "@/common/actions/cfa/cfa-segmentation.actions";
import {
  demandesActivationCfaDb,
  effectifsDb,
  invitationsArchiveDb,
  invitationsDb,
  missionLocaleCfaInvitationsDb,
  missionLocaleEffectifsDb,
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

const insererDemande = (organismeId: ObjectId, statut: StatutDemandeActivation, envoyee_at: Date) =>
  demandesActivationCfaDb().insertOne(
    testDoc<IDemandeActivationCfa>({ organisme_id: organismeId, statut, envoyee_at, email: "demande@cfa.fr" }),
    { bypassDocumentValidation: true }
  );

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
      nbCollaborations: 0,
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

    it("retient une demande d'activation envoyée ou dont l'invitation a expiré, pas un échec d'envoi", async () => {
      const envoyee = await insererCfa();
      await insererDemande(envoyee.organisme._id, "envoyee", date("2026-10-05T00:00:00.000Z"));
      const expiree = await insererCfa();
      await insererDemande(expiree.organisme._id, "invitation_expiree", date("2026-10-06T00:00:00.000Z"));
      const echec = await insererCfa();
      await insererDemande(echec.organisme._id, "echec", date("2026-10-07T00:00:00.000Z"));

      expect(await faitsDe(envoyee.organisme)).toMatchObject({
        contactAdmin: true,
        derniereInvitation: date("2026-10-05T00:00:00.000Z"),
      });
      expect((await faitsDe(expiree.organisme)).contactAdmin).toBe(true);
      expect(await faitsDe(echec.organisme)).toMatchObject({ contactAdmin: false, derniereInvitation: null });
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
