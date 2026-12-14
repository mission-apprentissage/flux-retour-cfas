import { strict as assert } from "assert";

import { AxiosInstance } from "axiosist";
import { ObjectId } from "mongodb";
import { IUsersMigration } from "shared/models/data/usersMigration.model";
import { it, describe, beforeEach, vi } from "vitest";

import { auditLogsDb, organisationsDb, organismesDb, usersMigrationDb } from "@/common/model/collections";
import { setTime } from "@/common/utils/timeUtils";
import { up as upEmailsEnMinuscules } from "@/db/migrations/20261103150000-emails-comptes-en-minuscules";
import { useMongo } from "@tests/jest/setupMongo";
import { id, initTestApp, testPasswordHash } from "@tests/utils/testUtils";

vi.mock("@/common/services/mailer/mailer");

const date = "2022-10-10T00:00:00.000Z";

const testUser: IUsersMigration = {
  _id: new ObjectId(id(1)),
  account_status: "CONFIRMED",
  password_updated_at: new Date(date),
  connection_history: [],
  emails: [],
  created_at: new Date(date),
  civility: "Madame",
  nom: "Dupont",
  prenom: "Jean",
  fonction: "Responsable administratif",
  email: "user@tdb.local",
  telephone: "",
  password: testPasswordHash,
  has_accept_cgu_version: "v0.1",
  organisation_id: new ObjectId(id(1)),
};

let app: Awaited<ReturnType<typeof initTestApp>>;
let httpClient: AxiosInstance;

describe("Authentification", () => {
  useMongo();
  beforeEach(async () => {
    app = await initTestApp();
    httpClient = app.httpClient;
    setTime(new Date(date));
  });

  describe("POST /v1/auth/login - authentification", () => {
    beforeEach(async () => {
      await Promise.all([
        organisationsDb().insertOne({
          _id: new ObjectId(id(1)),
          created_at: new Date(date),
          type: "DREETS",
          code_region: "53",
        }),
        usersMigrationDb().insertOne(testUser),
      ]);
    });

    it("Retourne un cookie de session", async () => {
      let response = await httpClient.post("/api/v1/auth/login", {
        email: "user@tdb.local",
        password: "MDP-azerty123",
      });

      assert.strictEqual(response.status, 200);
      const cookie = response.headers["set-cookie"]?.[0];
      assert.ok(cookie);
      assert.match(cookie, /^flux-retour-cfas-/);

      response = await httpClient.get("/api/v1/session", {
        headers: { cookie },
      });
      assert.strictEqual(response.status, 200);
      assert.deepStrictEqual(response.data, {
        _id: id(1),
        account_status: "CONFIRMED",
        civility: "Madame",
        created_at: date,
        email: "user@tdb.local",
        fonction: "Responsable administratif",
        has_accept_cgu_version: "v0.1",
        last_connection: date,
        nom: "Dupont",
        organisation: {
          _id: id(1),
          code_region: "53",
          created_at: date,
          type: "DREETS",
        },
        organisation_id: id(1),
        password_updated_at: date,
        prenom: "Jean",
        telephone: "",
        acl: {
          configurerModeTransmission: false,
          effectifsNominatifs: {
            abandon: {
              region: {
                $in: ["53"],
              },
            },
            apprenant: false,
            apprenti: false,
            inconnu: false,
            inscritSansContrat: {
              region: {
                $in: ["53"],
              },
            },
            rupturant: {
              region: {
                $in: ["53"],
              },
            },
          },
          indicateursEffectifs: {
            region: {
              $in: ["53"],
            },
          },
          infoTransmissionEffectifs: true,
          manageEffectifs: false,
          viewContacts: {
            region: {
              $in: ["53"],
            },
          },
        },
      });
    });

    it("Erreur si mauvais mot de passe", async () => {
      const response = await httpClient.post("/api/v1/auth/login", {
        email: "user@tdb.local",
        password: "wrong password",
      });

      assert.strictEqual(response.status, 401);
    });

    it("Erreur si compte inconnu", async () => {
      const response = await httpClient.post("/api/v1/auth/login", {
        email: "missing-user@tdb.local",
        password: "MDP-azerty123",
      });

      assert.strictEqual(response.status, 401);
    });

    it("Connecte un compte enregistré avec des majuscules, une fois son e-mail passé en minuscules", async () => {
      await usersMigrationDb().insertOne({ ...testUser, _id: new ObjectId(id(2)), email: "Direction@TDB.local" });
      await upEmailsEnMinuscules();

      const response = await httpClient.post("/api/v1/auth/login", {
        email: "Direction@TDB.local",
        password: "MDP-azerty123",
      });

      assert.strictEqual(response.status, 200);
      assert.ok(response.headers["set-cookie"]?.[0]);
    });

    it("Erreur si compte en attente de validation email", async () => {
      await usersMigrationDb().insertOne({
        ...testUser,
        _id: new ObjectId(id(2)),
        email: "user2@tdb.local",
        account_status: "PENDING_EMAIL_VALIDATION",
      });
      const response = await httpClient.post("/api/v1/auth/login", {
        email: "user2@tdb.local",
        password: "MDP-azerty123",
      });

      assert.strictEqual(response.status, 403);
      assert.deepStrictEqual(response.data, {
        error: "Forbidden",
        message: "Votre compte n'est pas encore validé.",
      });
    });

    it("Erreur si compte en attente de confirmation", async () => {
      await usersMigrationDb().insertOne({
        ...testUser,
        _id: new ObjectId(id(2)),
        email: "user2@tdb.local",
        account_status: "PENDING_ADMIN_VALIDATION",
      });
      const response = await httpClient.post("/api/v1/auth/login", {
        email: "user2@tdb.local",
        password: "MDP-azerty123",
      });

      assert.strictEqual(response.status, 403);
      assert.deepStrictEqual(response.data, {
        error: "Forbidden",
        message: "Votre compte n'est pas encore validé.",
      });
    });
  });

  describe("POST /v1/auth/login - reprise de collaboration à la reconnexion", () => {
    const organismeId = new ObjectId(id(3));
    const cfaOrganisationId = new ObjectId(id(2));
    const cfaUser: IUsersMigration = {
      ...testUser,
      _id: new ObjectId(id(2)),
      email: "cfa@tdb.local",
      organisation_id: cfaOrganisationId,
    };

    beforeEach(async () => {
      await Promise.all([
        organisationsDb().insertOne({
          _id: cfaOrganisationId,
          created_at: new Date(date),
          type: "ORGANISME_FORMATION",
          siret: "19040492100016",
          uai: "0802004U",
          organisme_id: organismeId.toString(),
          ml_beta_activated_at: new Date("2022-01-01T00:00:00.000Z"),
        }),
        organismesDb().insertOne(
          {
            _id: organismeId,
            siret: "19040492100016",
            uai: "0802004U",
            created_at: new Date(date),
            updated_at: new Date(date),
            contacts_from_referentiel: [],
            formations_count: 0,
            is_allowed_collab: true,
            collab_suspended_at: new Date("2022-10-01T00:00:00.000Z"),
            collab_inactivity_email_sent_at: new Date("2022-09-26T00:00:00.000Z"),
          },
          { bypassDocumentValidation: true }
        ),
        usersMigrationDb().insertOne(cfaUser),
      ]);
    });

    it("lève la suspension du CFA du membre qui se reconnecte", async () => {
      const response = await httpClient.post("/api/v1/auth/login", {
        email: "cfa@tdb.local",
        password: "MDP-azerty123",
      });
      assert.strictEqual(response.status, 200);

      const organisme = await organismesDb().findOne({ _id: organismeId });
      assert.strictEqual(organisme?.collab_suspended_at, undefined);
      assert.strictEqual(organisme?.collab_inactivity_email_sent_at, undefined);
      assert.ok(organisme?.collab_resumed_at instanceof Date);
      assert.strictEqual(organisme?.is_allowed_collab, true);

      const audit = await auditLogsDb().findOne({ action: "collab_resumed" });
      assert.ok(audit);
      assert.deepStrictEqual(audit.data, {
        organisme_id: organismeId,
        reason: "reconnexion",
        user_id: cfaUser._id.toString(),
      });
    });

    it("ne touche à rien pour un membre d'une autre organisation", async () => {
      await organisationsDb().insertOne({
        _id: new ObjectId(id(1)),
        created_at: new Date(date),
        type: "DREETS",
        code_region: "53",
      });
      await usersMigrationDb().insertOne(testUser);

      const response = await httpClient.post("/api/v1/auth/login", {
        email: "user@tdb.local",
        password: "MDP-azerty123",
      });
      assert.strictEqual(response.status, 200);

      const organisme = await organismesDb().findOne({ _id: organismeId });
      assert.ok(organisme?.collab_suspended_at instanceof Date);
      assert.strictEqual(await auditLogsDb().countDocuments({ action: "collab_resumed" }), 0);
    });
  });

  describe("POST /v1/auth/register - règles de mot de passe", () => {
    const registrationBody = (password: string, organisation: object = { type: "DREETS", code_region: "53" }) => ({
      user: {
        email: "nouveau@tdb.local",
        civility: "Madame",
        nom: "Dupont",
        prenom: "Jeanne",
        fonction: "Responsable administratif",
        telephone: "0102030405",
        password,
        has_accept_cgu_version: "v0.4",
      },
      organisation,
    });

    it.each([
      ["trop court", "Abcdef1!"],
      ["sans majuscule", "abcdefghijk1!"],
      ["sans minuscule", "ABCDEFGHIJK1!"],
      ["sans chiffre", "Abcdefghijkl!"],
      ["sans caractère spécial", "Abcdefghijk12"],
    ])("Refuse un mot de passe %s", async (_label, password) => {
      const response = await httpClient.post("/api/v1/auth/register", registrationBody(password));

      assert.strictEqual(response.status, 400);
      assert.strictEqual(await usersMigrationDb().countDocuments({}), 0);
    });

    it("Accepte un mot de passe conforme", async () => {
      const response = await httpClient.post("/api/v1/auth/register", registrationBody("Abcdefghijk1!"));

      assert.strictEqual(response.status, 200);
      assert.strictEqual(await usersMigrationDb().countDocuments({ email: "nouveau@tdb.local" }), 1);
    });

    describe("pour une mission locale", () => {
      const ML_ID = new ObjectId(id(50));
      const copieAuChoix = {
        type: "MISSION_LOCALE",
        nom: "MA MISSION LOCALE",
        ml_id: 481,
        derniere_activite: "2022-10-09T08:00:00.000Z",
        adresse: { departement: "33", code_postal: "33000", commune: "Bordeaux" },
      };

      beforeEach(async () => {
        await organisationsDb().insertOne({
          _id: ML_ID,
          created_at: new Date(date),
          type: "MISSION_LOCALE",
          nom: "MA MISSION LOCALE",
          ml_id: 481,
          derniere_activite: new Date("2022-10-09T17:30:00.000Z"),
          adresse: { departement: "33", code_postal: "33000", commune: "Bordeaux" },
        });
      });

      it("rattache l'agent à la ML existante même si sa dernière activité a changé depuis le choix", async () => {
        const response = await httpClient.post(
          "/api/v1/auth/register",
          registrationBody("Abcdefghijk1!", copieAuChoix)
        );

        assert.strictEqual(response.status, 200);
        const user = await usersMigrationDb().findOne({ email: "nouveau@tdb.local" });
        assert.strictEqual(user?.organisation_id.toString(), ML_ID.toString());
        assert.strictEqual(await organisationsDb().countDocuments({ ml_id: 481 }), 1);
      });

      it("refuse une ML inconnue sans rien créer", async () => {
        const response = await httpClient.post(
          "/api/v1/auth/register",
          registrationBody("Abcdefghijk1!", { ...copieAuChoix, ml_id: 9999 })
        );

        assert.strictEqual(response.status, 400);
        assert.strictEqual(await organisationsDb().countDocuments({ type: "MISSION_LOCALE" }), 1);
        assert.strictEqual(await usersMigrationDb().countDocuments({}), 0);
      });
    });

    it("Exige 20 caractères pour une organisation ADMINISTRATEUR", async () => {
      const response = await httpClient.post(
        "/api/v1/auth/register",
        registrationBody("Abcdefghijk1!", { type: "ADMINISTRATEUR" })
      );

      assert.strictEqual(response.status, 400);
      assert.strictEqual(await usersMigrationDb().countDocuments({}), 0);
    });
  });
});
