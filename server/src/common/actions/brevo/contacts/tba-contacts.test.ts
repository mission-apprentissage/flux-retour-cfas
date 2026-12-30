import { ObjectId } from "bson";
import type { IBrevoSyncSettings, IMissionLocaleEffectif, IMissionLocaleStats } from "shared/models";
import type { IEffectif } from "shared/models/data/effectifs.model";
import type { IEffectifDECA } from "shared/models/data/effectifsDECA.model";
import type { IOrganisation } from "shared/models/data/organisations.model";
import type { IOrganisme } from "shared/models/data/organismes.model";
import type { IUsersMigration } from "shared/models/data/usersMigration.model";
import { addDaysUTC, normalizeToUTCDay } from "shared/utils/date";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { computeStatsForDate } from "@/common/actions/admin/collaborations/collaboration-stats.actions";
import {
  brevoSyncSettingsDb,
  connexionInvitationsDb,
  effectifsDb,
  effectifsDECADb,
  missionLocaleEffectifsDb,
  missionLocaleStatsDb,
  organisationsDb,
  organismesDb,
  usersMigrationDb,
} from "@/common/model/collections";
import { useMongo } from "@tests/jest/setupMongo";
import { DeepPartial, testDoc, testDocs } from "@tests/utils/testUtils";

import {
  buildOrganisme,
  buildOrgaMl,
  buildOrgaOf,
  buildRupturant,
  buildUser,
  NOW,
  resetFixtureCounters,
} from "./fixtures";
import { tbaContactsContactList } from "./tba-contacts";

useMongo();

const buildEffectif = (
  organismeId: ObjectId,
  statut: "APPRENTI" | "RUPTURANT",
  override: Record<string, unknown> = {}
) => ({
  _id: new ObjectId(),
  organisme_id: organismeId,
  annee_scolaire: "2025-2026",
  source: "ERP",
  apprenant: { nom: "X", prenom: "Y", date_de_naissance: new Date("2005-01-01") },
  formation: { libelle_long: "BTS" },
  _computed: { statut: { en_cours: statut } },
  created_at: NOW,
  updated_at: NOW,
  ...override,
});

const buildMlStatsDoc = (
  mlId: ObjectId,
  stats: { total: number; a_traiter: number; traite: number },
  override: DeepPartial<IMissionLocaleStats> = {}
) => ({
  _id: new ObjectId(),
  mission_locale_id: mlId,
  computed_day: NOW,
  stats: {
    total: stats.total,
    a_traiter: stats.a_traiter,
    traite: stats.traite,
    rdv_pris: 0,
    rdv_pris_decouverts: 0,
    nouveau_projet: 0,
    deja_accompagne: 0,
    contacte_sans_retour: 0,
    injoignables: 0,
    coordonnees_incorrectes: 0,
    autre: 0,
    cherche_contrat: 0,
    reorientation: 0,
    ne_veut_pas_accompagnement: 0,
    ne_souhaite_pas_etre_recontacte: 0,
    autre_avec_contact: 0,
    deja_connu: 0,
    mineur: 0,
    mineur_a_traiter: 0,
    mineur_traite: 0,
    mineur_rdv_pris: 0,
    mineur_nouveau_projet: 0,
    mineur_deja_accompagne: 0,
    mineur_contacte_sans_retour: 0,
    mineur_injoignables: 0,
    mineur_coordonnees_incorrectes: 0,
    mineur_autre: 0,
    mineur_cherche_contrat: 0,
    mineur_reorientation: 0,
    mineur_ne_veut_pas_accompagnement: 0,
    mineur_ne_souhaite_pas_etre_recontacte: 0,
    mineur_autre_avec_contact: 0,
    rqth: 0,
    rqth_a_traiter: 0,
    rqth_traite: 0,
    rqth_rdv_pris: 0,
    rqth_nouveau_projet: 0,
    rqth_deja_accompagne: 0,
    rqth_contacte_sans_retour: 0,
    rqth_injoignables: 0,
    rqth_coordonnees_incorrectes: 0,
    rqth_autre: 0,
    rqth_cherche_contrat: 0,
    rqth_reorientation: 0,
    rqth_ne_veut_pas_accompagnement: 0,
    rqth_ne_souhaite_pas_etre_recontacte: 0,
    rqth_autre_avec_contact: 0,
    abandon: 0,
  },
  created_at: NOW,
  ...override,
});

const ACTIVATED_AT = new Date("2026-03-01T00:00:00.000Z");

const insertCfa = async (
  opts: { eligible?: boolean; activatedAt?: Date; organisme?: DeepPartial<IOrganisme> } = {}
) => {
  const orgaOf = buildOrgaOf(opts.activatedAt ? { ml_beta_activated_at: opts.activatedAt } : {});
  const organisme = buildOrganisme(orgaOf, { nature: "responsable_formateur", ...opts.organisme });
  await organisationsDb().insertOne(testDoc<IOrganisation>(orgaOf));
  await organismesDb().insertOne(testDoc<IOrganisme>(organisme));
  await usersMigrationDb().insertOne(testDoc<IUsersMigration>(buildUser(orgaOf)));
  if (opts.eligible !== false) {
    await effectifsDb().insertMany([testDoc<IEffectif>(buildEffectif(organisme._id, "APPRENTI"))], {
      bypassDocumentValidation: true,
    });
  }
  return { orgaOf, organisme };
};

const buildCollab = (
  organismeId: ObjectId,
  mlId: ObjectId,
  reponseAt: Date,
  override: DeepPartial<IMissionLocaleEffectif> = {}
) => buildRupturant(organismeId, mlId, { organisme_data: { acc_conjoint: true, reponse_at: reponseAt }, ...override });

describe("tbaContactsContactList", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    resetFixtureCounters();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("fetchContacts - happy path CFA", () => {
    it("retourne un user CFA nominal avec tous ses attributs Brevo + compteurs", async () => {
      const orgaOf = buildOrgaOf();
      const organisme = buildOrganisme(orgaOf, {
        mode_de_transmission: "API",
        erps: ["ypareo"],
        api_key_hash: "hash-abc",
        last_transmission_date: new Date("2026-04-01T00:00:00.000Z"),
        effectifs_current_year_count: 2,
        organismesFormateurs: [
          { siret: "11111111111111", uai: "0111111A" },
          { siret: "22222222222222", uai: "0222222B" },
          { siret: "33333333333333", uai: "0333333C" },
        ],
      });
      const user = buildUser(orgaOf, { email: "alice@example.com" });

      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaOf));
      await organismesDb().insertOne(testDoc<IOrganisme>(organisme));
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(user));
      await effectifsDb().insertMany(
        [
          testDoc<IEffectif>(buildEffectif(organisme._id, "APPRENTI")),
          testDoc<IEffectif>(buildEffectif(organisme._id, "APPRENTI")),
          testDoc<IEffectif>(buildEffectif(organisme._id, "RUPTURANT")),
        ],
        { bypassDocumentValidation: true }
      );

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(1);
      const lienConnexion = contacts[0].attributes.CFA_LIEN_CONNEXION_PERSONNALISE as string;
      expect(lienConnexion).toMatch(/^http:\/\/localhost:3000\/auth\/connexion\?invitationToken=[a-f0-9]+/);
      expect(lienConnexion).toContain("utm_source=brevo");
      expect(lienConnexion).toContain("utm_medium=email");

      expect(contacts[0]).toMatchObject({
        email: "alice@example.com",
        attributes: {
          CIVILITE: "Mme",
          NOM: "Dupont",
          PRENOM: "Alice",
          FONCTION: "Conseillère",
          TELEPHONE: "+33123456789",
          SOURCE_EMAIL: "users_tba",
          STATUT_COMPTE_USER: "CONFIRMED",
          ORGANISATION: "Mon CFA",
          TYPE_ORGANISATION: "ORGANISME_FORMATION",
          CFA_RESEAUX: "CMA",
          REGION: "Île-de-France",
          DEPARTEMENT_NOM: "Paris",
          DEPARTEMENT_NUM: "75",
          ENSEIGNE: "Mon CFA",
          RAISON_SOCIALE: "Mon CFA SARL",
          SIRET: orgaOf.siret,
          UAI: orgaOf.uai,
          UAI_SIRET: `${orgaOf.uai}_${orgaOf.siret}`,
          STATUT_SIRET: "ouvert",
          ORGANISME_ID: String(organisme._id),
          URL_TBA: "http://localhost:3000/cfa",
          CFA_NATURE: null,
          CFA_NB_FORMATEURS: 3,
          CFA_ERP_OU_DECA: "ERP",
          CFA_ERP: "ypareo",
          CFA_STATUT_CLE_API: "oui",
          // Pas d'erreur de transmission → null (et non 0).
          CFA_NB_ERREURS_TRANSMISSION: null,
          CFA_NB_APPRENANTS_ERP: 2,
          // 0 traité comme "pas de donnée" → null côté payload Brevo.
          CFA_NB_APPRENANTS_DECA: null,
          CFA_NB_RUPTURANTS_ERP: 1,
          CFA_NB_RUPTURANTS_DECA: null,
          // organisme sans `nature` → ne passe pas les checks d'éligibilité V2
          CFA_STATUT_V2: "exclu",
          ML_NB_RUPTURANTS_TOTAL: null,
          ML_NB_RUPTURANTS_A_TRAITER: null,
          ML_NB_RUPTURANTS_TRAITES: null,
          ML_POURCENTAGE_RUPTURANTS_TRAITES: null,
        },
      });

      // CFA_ERP_CLIENT volontairement ABSENT du payload (préserve la valeur Brevo manuelle).
      expect("CFA_ERP_CLIENT" in contacts[0].attributes).toBe(false);
    });
  });

  describe("fetchContacts - happy path ML", () => {
    it("retourne un user Mission Locale avec stats ML, cfa_* à null", async () => {
      const orgaMl = buildOrgaMl("ML PARIS");
      const user = buildUser(orgaMl, { email: "bob@ml.fr" });

      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaMl));
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(user));
      await missionLocaleStatsDb().insertOne(
        testDoc<IMissionLocaleStats>(buildMlStatsDoc(orgaMl._id, { total: 50, a_traiter: 10, traite: 40 })),
        { bypassDocumentValidation: true }
      );

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(1);
      expect(contacts[0]).toMatchObject({
        email: "bob@ml.fr",
        attributes: {
          NOM: "Dupont",
          PRENOM: "Alice",
          ORGANISATION: "ML PARIS",
          TYPE_ORGANISATION: "MISSION_LOCALE",
          SIRET: null,
          UAI: null,
          STATUT_SIRET: null,
          ORGANISME_ID: null,
          URL_TBA: null,
          CFA_NATURE: null,
          CFA_NB_FORMATEURS: null,
          CFA_ERP: null,
          CFA_STATUT_CLE_API: null,
          CFA_NB_APPRENANTS_ERP: null,
          CFA_NB_APPRENANTS_DECA: null,
          CFA_NB_RUPTURANTS_ERP: null,
          CFA_NB_RUPTURANTS_DECA: null,
          ML_NB_RUPTURANTS_TOTAL: 50,
          ML_NB_RUPTURANTS_A_TRAITER: 10,
          ML_NB_RUPTURANTS_TRAITES: 40,
          ML_POURCENTAGE_RUPTURANTS_TRAITES: 80,
        },
      });
      expect("CFA_ERP_CLIENT" in contacts[0].attributes).toBe(false);
    });

    it("retourne 0 pour total/a_traiter/traite quand pas de doc missionLocaleStats", async () => {
      const orgaMl = buildOrgaMl("ML SOLO");
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaMl));
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(buildUser(orgaMl)));

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(1);
      expect(contacts[0].attributes.ML_NB_RUPTURANTS_TOTAL).toBe(0);
      expect(contacts[0].attributes.ML_NB_RUPTURANTS_A_TRAITER).toBe(0);
      expect(contacts[0].attributes.ML_NB_RUPTURANTS_TRAITES).toBe(0);
      expect(contacts[0].attributes.ML_POURCENTAGE_RUPTURANTS_TRAITES).toBe(0);
    });

    it("prend toujours le snapshot le plus récent quand plusieurs computed_day existent pour la même ML", async () => {
      const orgaMl = buildOrgaMl("ML STALE");
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaMl));
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(buildUser(orgaMl)));

      const yesterday = new Date(NOW.getTime() - 24 * 3600 * 1000);
      await missionLocaleStatsDb().insertMany(
        [
          testDoc<IMissionLocaleStats>(
            buildMlStatsDoc(orgaMl._id, { total: 100, a_traiter: 100, traite: 0 }, { computed_day: yesterday })
          ),
          testDoc<IMissionLocaleStats>(buildMlStatsDoc(orgaMl._id, { total: 100, a_traiter: 20, traite: 80 })),
        ],
        { bypassDocumentValidation: true }
      );

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts[0].attributes.ML_NB_RUPTURANTS_A_TRAITER).toBe(20);
      expect(contacts[0].attributes.ML_NB_RUPTURANTS_TRAITES).toBe(80);
    });
  });

  describe("fetchContacts - exclusions", () => {
    it("exclut un user désinscrit (unsubscribe: true)", async () => {
      const orgaOf = buildOrgaOf();
      const organisme = buildOrganisme(orgaOf);
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaOf));
      await organismesDb().insertOne(testDoc<IOrganisme>(organisme));
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(buildUser(orgaOf, { unsubscribe: true })));

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toEqual([]);
    });

    it("exclut un user ADMINISTRATEUR (compte interne TBA)", async () => {
      const orgaAdmin = {
        _id: new ObjectId(),
        type: "ADMINISTRATEUR" as const,
        created_at: NOW,
      };
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaAdmin));
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(buildUser(orgaAdmin)));

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toEqual([]);
    });
  });

  describe("fetchContacts - statuts de compte", () => {
    it("inclut les 3 statuts (CONFIRMED, PENDING_ADMIN_VALIDATION, PENDING_EMAIL_VALIDATION) et reflète STATUT_COMPTE_USER", async () => {
      const orgaOf = buildOrgaOf();
      const organisme = buildOrganisme(orgaOf);
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaOf));
      await organismesDb().insertOne(testDoc<IOrganisme>(organisme));
      await usersMigrationDb().insertMany([
        testDoc<IUsersMigration>(buildUser(orgaOf, { account_status: "CONFIRMED" })),
        testDoc<IUsersMigration>(buildUser(orgaOf, { account_status: "PENDING_ADMIN_VALIDATION" })),
        testDoc<IUsersMigration>(buildUser(orgaOf, { account_status: "PENDING_EMAIL_VALIDATION" })),
        testDoc<IUsersMigration>( // exclus malgré un statut valide
          buildUser(orgaOf, { account_status: "CONFIRMED", unsubscribe: true })
        ),
      ]);

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(3);
      expect(new Set(contacts.map((c) => c.attributes.STATUT_COMPTE_USER))).toEqual(
        new Set(["CONFIRMED", "PENDING_ADMIN_VALIDATION", "PENDING_EMAIL_VALIDATION"])
      );
    });
  });

  describe("fetchContacts - filtre unitaire (userIds)", () => {
    it("ne renvoie que les utilisateurs ciblés", async () => {
      const orgaOf = buildOrgaOf();
      const organisme = buildOrganisme(orgaOf);
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaOf));
      await organismesDb().insertOne(testDoc<IOrganisme>(organisme));
      const user1 = buildUser(orgaOf);
      const user2 = buildUser(orgaOf);
      await usersMigrationDb().insertMany([testDoc<IUsersMigration>(user1), testDoc<IUsersMigration>(user2)]);

      const contacts = await tbaContactsContactList.fetchContacts({ userIds: [user1._id] });

      expect(contacts).toHaveLength(1);
      expect(contacts[0].email).toBe(user1.email.toLowerCase());
    });

    it("renvoie un tableau vide si l'utilisateur ciblé est hors-périmètre (unsubscribe)", async () => {
      const orgaOf = buildOrgaOf();
      const organisme = buildOrganisme(orgaOf);
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaOf));
      await organismesDb().insertOne(testDoc<IOrganisme>(organisme));
      const user = buildUser(orgaOf, { unsubscribe: true });
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(user));

      const contacts = await tbaContactsContactList.fetchContacts({ userIds: [user._id] });

      expect(contacts).toEqual([]);
    });
  });

  describe("fetchContacts - attributs partagés", () => {
    it("STATUT_SIRET='fermé' quand organisme.ferme=true", async () => {
      const orgaOf = buildOrgaOf();
      const organisme = buildOrganisme(orgaOf, { ferme: true });
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaOf));
      await organismesDb().insertOne(testDoc<IOrganisme>(organisme));
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(buildUser(orgaOf)));

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(1);
      expect(contacts[0].attributes.STATUT_SIRET).toBe("fermé");
    });

    it("STATUT_SIRET=null quand la typologie d'organisation n'a pas de SIRET", async () => {
      const orgaArml = {
        _id: new ObjectId(),
        type: "ARML" as const,
        nom: "ARML Île-de-France",
        region_list: ["11"],
        created_at: NOW,
      };
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaArml));
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(buildUser(orgaArml)));

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(1);
      expect(contacts[0].attributes.STATUT_SIRET).toBeNull();
      expect(contacts[0].attributes.SIRET).toBeNull();
      expect(contacts[0].attributes.TYPE_ORGANISATION).toBe("ARML");
    });

    it("DDETS : ORGANISATION/REGION/DEPARTEMENT_* dérivés depuis code_departement", async () => {
      const orgaDdets = {
        _id: new ObjectId(),
        type: "DDETS" as const,
        code_departement: "42" as const,
        created_at: NOW,
      };
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaDdets));
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(buildUser(orgaDdets)));

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(1);
      expect(contacts[0].attributes.ORGANISATION).toBe("DDETS Loire");
      expect(contacts[0].attributes.DEPARTEMENT_NUM).toBe("42");
      expect(contacts[0].attributes.DEPARTEMENT_NOM).toBe("Loire");
      // Région dérivée du département (Loire → Auvergne-Rhône-Alpes, code 84).
      expect(contacts[0].attributes.REGION).toBe("Auvergne-Rhône-Alpes");
    });

    it("DEPARTEMENT_NOM dérive le libellé depuis le code (75 → Paris)", async () => {
      const orgaOf = buildOrgaOf();
      const organisme = buildOrganisme(orgaOf, {
        adresse: { region: "11", departement: "75", academie: "01", commune: "Paris" },
      });
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaOf));
      await organismesDb().insertOne(testDoc<IOrganisme>(organisme));
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(buildUser(orgaOf)));

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(1);
      expect(contacts[0].attributes.REGION).toBe("Île-de-France");
      expect(contacts[0].attributes.DEPARTEMENT_NUM).toBe("75");
      expect(contacts[0].attributes.DEPARTEMENT_NOM).toBe("Paris");
      expect(contacts[0].attributes.ACADEMIE).toBe("Paris");
    });

    it("ML_DATE_ACTIVATION_ML null côté OF (réservé aux Mission Locale)", async () => {
      const activatedAt = new Date("2026-01-15T10:00:00.000Z");
      const orgaOf = buildOrgaOf({ ml_beta_activated_at: activatedAt });
      const organisme = buildOrganisme(orgaOf);
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaOf));
      await organismesDb().insertOne(testDoc<IOrganisme>(organisme));
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(buildUser(orgaOf)));

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(1);
      expect(contacts[0].attributes.ML_DATE_ACTIVATION_ML).toBeNull();
    });

    // Régression : l'attribut lisait `ml_beta_activated_at`, champ propre aux
    // organisations OF — il était donc vide pour 100 % des contacts ML.
    it("ML_DATE_ACTIVATION_ML reprend `activated_at` de l'organisation ML", async () => {
      const activatedAt = new Date("2026-01-15T10:00:00.000Z");
      const orgaMl = buildOrgaMl("ML ACTIVE", { activated_at: activatedAt });
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaMl));
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(buildUser(orgaMl)));

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(1);
      expect(contacts[0].attributes.ML_DATE_ACTIVATION_ML).toEqual(activatedAt);
    });

    it("ML_DATE_ACTIVATION_ML null si la ML n'a pas de `activated_at`", async () => {
      const { activated_at: _activatedAt, ...orgaMl } = buildOrgaMl("ML INACTIVE");
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaMl));
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(buildUser(orgaMl)));

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts[0].attributes.ML_DATE_ACTIVATION_ML).toBeNull();
    });
  });

  describe("fetchContacts - compteurs CFA APPRENANTS / RUPTURANTS", () => {
    it("compte les apprenants et rupturants ERP et DECA séparément", async () => {
      const orgaOf = buildOrgaOf();
      // ERP apprenants = `effectifs_current_year_count` pré-calculé sur l'organisme.
      const organisme = buildOrganisme(orgaOf, { effectifs_current_year_count: 3 });
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaOf));
      await organismesDb().insertOne(testDoc<IOrganisme>(organisme));
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(buildUser(orgaOf)));

      // ERP rupturants = contrats avec date_rupture dans l'année civile courante.
      await effectifsDb().insertMany(
        [
          testDoc<IEffectif>(buildEffectif(organisme._id, "RUPTURANT")),
          testDoc<IEffectif>(buildEffectif(organisme._id, "RUPTURANT")),
        ],
        { bypassDocumentValidation: true }
      );
      // DECA = effectifsDECA avec formation.date_entree dans l'année civile courante.
      // Rupturants DECA = sous-ensemble avec contrats[0].date_rupture non nul.
      await effectifsDECADb().insertMany(
        [
          testDoc<IEffectifDECA>(buildEffectif(organisme._id, "APPRENTI")),
          testDoc<IEffectifDECA>(buildEffectif(organisme._id, "RUPTURANT")),
          testDoc<IEffectifDECA>(buildEffectif(organisme._id, "RUPTURANT")),
          testDoc<IEffectifDECA>(buildEffectif(organisme._id, "RUPTURANT")),
        ],
        { bypassDocumentValidation: true }
      );

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(1);
      expect(contacts[0].attributes.CFA_NB_APPRENANTS_ERP).toBe(3);
      expect(contacts[0].attributes.CFA_NB_APPRENANTS_DECA).toBe(4);
      expect(contacts[0].attributes.CFA_NB_RUPTURANTS_ERP).toBe(2);
      expect(contacts[0].attributes.CFA_NB_RUPTURANTS_DECA).toBe(3);
    });

    it("CFA_ERP_OU_DECA='DECA' quand pas d'ERPs déclarés mais apprenants DECA présents", async () => {
      const orgaOf = buildOrgaOf();
      const organisme = buildOrganisme(orgaOf);
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaOf));
      await organismesDb().insertOne(testDoc<IOrganisme>(organisme));
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(buildUser(orgaOf)));
      await effectifsDECADb().insertMany([testDoc<IEffectifDECA>(buildEffectif(organisme._id, "APPRENTI"))], {
        bypassDocumentValidation: true,
      });

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts[0].attributes.CFA_ERP_OU_DECA).toBe("DECA");
    });
  });

  describe("fetchContacts - extension campagne CFA (CFA_NB_JEUNES_EN_RUPTURE, CFA_LISTE_MISSIONS_LOCALES)", () => {
    it("retourne 0 / 0 / '' quand l'organisme n'a aucun rupturant suivi par une ML", async () => {
      const orgaOf = buildOrgaOf();
      const organisme = buildOrganisme(orgaOf);
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaOf));
      await organismesDb().insertOne(testDoc<IOrganisme>(organisme));
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(buildUser(orgaOf)));

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(1);
      expect(contacts[0].attributes.CFA_NB_JEUNES_EN_RUPTURE).toBe(0);
      expect(contacts[0].attributes.CFA_NB_MISSIONS_LOCALES_PARTENAIRES).toBe(0);
      expect(contacts[0].attributes.CFA_LISTE_MISSIONS_LOCALES).toBe("");
    });

    it("compte les jeunes en rupture par ML et formate la liste avec 'et N autres'", async () => {
      const orgaOf = buildOrgaOf();
      const organisme = buildOrganisme(orgaOf);
      const mlA = buildOrgaMl("ML A");
      const mlB = buildOrgaMl("ML B");
      const mlC = buildOrgaMl("ML C");

      await organisationsDb().insertMany([
        testDoc<IOrganisation>(orgaOf),
        testDoc<IOrganisation>(mlA),
        testDoc<IOrganisation>(mlB),
        testDoc<IOrganisation>(mlC),
      ]);
      await organismesDb().insertOne(testDoc<IOrganisme>(organisme));
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(buildUser(orgaOf)));
      // ML A : 3 rupturants, ML B : 2, ML C : 1 → "ML A, ML B et 1 autre"
      await missionLocaleEffectifsDb().insertMany(
        [
          testDoc<IMissionLocaleEffectif>(buildRupturant(organisme._id, mlA._id)),
          testDoc<IMissionLocaleEffectif>(buildRupturant(organisme._id, mlA._id)),
          testDoc<IMissionLocaleEffectif>(buildRupturant(organisme._id, mlA._id)),
          testDoc<IMissionLocaleEffectif>(buildRupturant(organisme._id, mlB._id)),
          testDoc<IMissionLocaleEffectif>(buildRupturant(organisme._id, mlB._id)),
          testDoc<IMissionLocaleEffectif>(buildRupturant(organisme._id, mlC._id)),
        ],
        { bypassDocumentValidation: true }
      );

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(1);
      expect(contacts[0].attributes.CFA_NB_JEUNES_EN_RUPTURE).toBe(6);
      expect(contacts[0].attributes.CFA_NB_MISSIONS_LOCALES_PARTENAIRES).toBe(3);
      expect(contacts[0].attributes.CFA_LISTE_MISSIONS_LOCALES).toBe("ML A, ML B et 1 autre");
    });

    it("formate '2 ML' sans suffixe", async () => {
      const orgaOf = buildOrgaOf();
      const organisme = buildOrganisme(orgaOf);
      const mlA = buildOrgaMl("ML A");
      const mlB = buildOrgaMl("ML B");

      await organisationsDb().insertMany([
        testDoc<IOrganisation>(orgaOf),
        testDoc<IOrganisation>(mlA),
        testDoc<IOrganisation>(mlB),
      ]);
      await organismesDb().insertOne(testDoc<IOrganisme>(organisme));
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(buildUser(orgaOf)));
      await missionLocaleEffectifsDb().insertMany(
        [
          testDoc<IMissionLocaleEffectif>(buildRupturant(organisme._id, mlA._id)),
          testDoc<IMissionLocaleEffectif>(buildRupturant(organisme._id, mlA._id)),
          testDoc<IMissionLocaleEffectif>(buildRupturant(organisme._id, mlB._id)),
        ],
        { bypassDocumentValidation: true }
      );

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts[0].attributes.CFA_NB_JEUNES_EN_RUPTURE).toBe(3);
      expect(contacts[0].attributes.CFA_NB_MISSIONS_LOCALES_PARTENAIRES).toBe(2);
      expect(contacts[0].attributes.CFA_LISTE_MISSIONS_LOCALES).toBe("ML A, ML B");
    });

    it("les champs d'extension sont null côté ML (réservés aux OF)", async () => {
      const orgaMl = buildOrgaMl("ML PARIS");
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaMl));
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(buildUser(orgaMl)));

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(1);
      expect(contacts[0].attributes.CFA_NB_JEUNES_EN_RUPTURE).toBeNull();
      expect(contacts[0].attributes.CFA_NB_MISSIONS_LOCALES_PARTENAIRES).toBeNull();
      expect(contacts[0].attributes.CFA_LISTE_MISSIONS_LOCALES).toBeNull();
    });
  });

  describe("fetchContacts - CFA_STATUT_V2 (activation V2, définition du tableau de bord)", () => {
    it("'oui' quand l'organisme est éligible et activé (ml_beta_activated_at), sans is_allowed_deca", async () => {
      await insertCfa({ activatedAt: ACTIVATED_AT });

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(1);
      expect(contacts[0].attributes.CFA_STATUT_V2).toBe("oui");
    });

    it("'activable' quand l'organisme est éligible sans date d'activation", async () => {
      await insertCfa();

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(1);
      expect(contacts[0].attributes.CFA_STATUT_V2).toBe("activable");
    });

    it("'oui' quand l'organisme est activé mais hors périmètre compatible (nature responsable)", async () => {
      await insertCfa({ activatedAt: ACTIVATED_AT, organisme: { nature: "responsable" } });

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(1);
      expect(contacts[0].attributes.CFA_STATUT_V2).toBe("oui");
      expect(contacts[0].attributes.CFA_DATE_ACTIVATION_V2).toEqual(ACTIVATED_AT);
    });

    it("'exclu' quand l'organisme n'est ni activé ni compatible", async () => {
      await insertCfa({ eligible: false });

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(1);
      expect(contacts[0].attributes.CFA_STATUT_V2).toBe("exclu");
      expect(contacts[0].attributes.CFA_DATE_ACTIVATION_V2).toBeNull();
    });

    it("'exclu' quand l'organisme est fermé (ferme=true)", async () => {
      await insertCfa({ activatedAt: ACTIVATED_AT, organisme: { ferme: true } });

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(1);
      expect(contacts[0].attributes.CFA_STATUT_V2).toBe("exclu");
    });

    it("null côté ML (réservé aux OF)", async () => {
      const orgaMl = buildOrgaMl("ML PARIS");
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaMl));
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(buildUser(orgaMl)));

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(1);
      expect(contacts[0].attributes.CFA_STATUT_V2).toBeNull();
      expect(contacts[0].attributes.CFA_DATE_ACTIVATION_V2).toBeNull();
    });
  });

  describe("fetchContacts - CFA_DATE_ACTIVATION_V2", () => {
    it("retient la plus ancienne ml_beta_activated_at parmi les organisations de l'organisme", async () => {
      const { organisme } = await insertCfa({ activatedAt: ACTIVATED_AT });
      await organisationsDb().insertOne(
        testDoc<IOrganisation>(
          buildOrgaOf({
            organisme_id: String(organisme._id),
            ml_beta_activated_at: new Date("2026-02-10T00:00:00.000Z"),
          })
        )
      );

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(1);
      expect(contacts[0].attributes.CFA_STATUT_V2).toBe("oui");
      expect(contacts[0].attributes.CFA_DATE_ACTIVATION_V2).toEqual(new Date("2026-02-10T00:00:00.000Z"));
    });

    it("null quand l'organisme est 'activable'", async () => {
      await insertCfa();

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts[0].attributes.CFA_STATUT_V2).toBe("activable");
      expect(contacts[0].attributes.CFA_DATE_ACTIVATION_V2).toBeNull();
    });
  });

  describe("fetchContacts - CFA_NB_COLLABORATIONS / CFA_DATE_DERNIERE_COLLABORATION", () => {
    it("compte les dossiers acc_conjoint envoyés depuis le 01/01/2026 et retient la date la plus récente", async () => {
      const { organisme } = await insertCfa({ activatedAt: ACTIVATED_AT });
      const mlId = new ObjectId();
      await missionLocaleEffectifsDb().insertMany(
        testDocs<IMissionLocaleEffectif>([
          buildCollab(organisme._id, mlId, new Date("2026-02-01T00:00:00.000Z")),
          buildCollab(organisme._id, mlId, new Date("2026-04-15T00:00:00.000Z")),
          buildCollab(organisme._id, mlId, new Date("2025-12-31T23:59:59.000Z")),
          buildCollab(organisme._id, mlId, new Date("2026-05-01T00:00:00.000Z"), { soft_deleted: true }),
          buildRupturant(organisme._id, mlId, {
            organisme_data: { acc_conjoint: false, reponse_at: new Date("2026-05-02T00:00:00.000Z") },
          }),
        ]),
        { bypassDocumentValidation: true }
      );

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(1);
      expect(contacts[0].attributes.CFA_NB_COLLABORATIONS).toBe(2);
      expect(contacts[0].attributes.CFA_DATE_DERNIERE_COLLABORATION).toEqual(new Date("2026-04-15T00:00:00.000Z"));
    });

    it("0 et null quand aucun dossier n'a été envoyé", async () => {
      const { organisme } = await insertCfa({ activatedAt: ACTIVATED_AT });
      await missionLocaleEffectifsDb().insertOne(
        testDoc<IMissionLocaleEffectif>(buildRupturant(organisme._id, new ObjectId())),
        {
          bypassDocumentValidation: true,
        }
      );

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts[0].attributes.CFA_NB_COLLABORATIONS).toBe(0);
      expect(contacts[0].attributes.CFA_DATE_DERNIERE_COLLABORATION).toBeNull();
    });

    it("null côté ML (réservé aux OF)", async () => {
      const orgaMl = buildOrgaMl("ML PARIS");
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaMl));
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(buildUser(orgaMl)));

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts[0].attributes.CFA_NB_COLLABORATIONS).toBeNull();
      expect(contacts[0].attributes.CFA_DATE_DERNIERE_COLLABORATION).toBeNull();
    });
  });

  describe("fetchContacts - parité avec le tableau de bord de collaboration", () => {
    it("les attributs agrégés par ORGANISME_ID retrouvent cfa_actives, cfa_compatibles et cfa_with_collab", async () => {
      const mlId = new ObjectId();
      const a = await insertCfa({ activatedAt: ACTIVATED_AT });
      const b = await insertCfa({ activatedAt: ACTIVATED_AT });
      const c = await insertCfa();
      const d = await insertCfa({ activatedAt: ACTIVATED_AT, organisme: { ferme: true } });
      const e = await insertCfa();
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(buildUser(e.orgaOf)));
      await missionLocaleEffectifsDb().insertMany(
        testDocs<IMissionLocaleEffectif>([
          buildCollab(a.organisme._id, mlId, new Date("2026-02-01T00:00:00.000Z")),
          buildCollab(a.organisme._id, mlId, new Date("2026-03-01T00:00:00.000Z")),
          buildCollab(a.organisme._id, mlId, new Date("2025-11-01T00:00:00.000Z")),
          buildCollab(c.organisme._id, mlId, new Date("2026-03-01T00:00:00.000Z")),
          buildCollab(d.organisme._id, mlId, new Date("2026-03-01T00:00:00.000Z")),
          buildRupturant(b.organisme._id, mlId),
        ]),
        { bypassDocumentValidation: true }
      );

      const [contacts, stats] = await Promise.all([
        tbaContactsContactList.fetchContacts(),
        computeStatsForDate(addDaysUTC(normalizeToUTCDay(NOW), 1)),
      ]);

      const byStatut = { oui: new Set<string>(), activable: new Set<string>(), exclu: new Set<string>() };
      const ouiWithCollab = new Set<string>();
      for (const contact of contacts) {
        const organismeId = contact.attributes.ORGANISME_ID as string;
        const statut = contact.attributes.CFA_STATUT_V2 as keyof typeof byStatut;
        byStatut[statut].add(organismeId);
        if (statut === "oui" && (contact.attributes.CFA_NB_COLLABORATIONS as number) > 0) {
          ouiWithCollab.add(organismeId);
        }
      }

      expect(contacts).toHaveLength(6);
      expect(stats.national.activation).toEqual({
        cfa_compatibles: 4,
        cfa_avec_compte: 4,
        cfa_actives: 2,
        cfa_with_collab: 1,
      });
      expect(byStatut.oui.size).toBe(stats.national.activation.cfa_actives);
      expect(byStatut.oui.size + byStatut.activable.size).toBe(stats.national.activation.cfa_compatibles);
      expect(ouiWithCollab.size).toBe(stats.national.activation.cfa_with_collab);
      expect(byStatut.exclu).toEqual(new Set([String(d.organisme._id)]));
    });
  });
  describe("fetchContacts - effet de bord sur connexionInvitations", () => {
    it("sync réelle : crée une invitation de connexion par user en DB, source=tba-contacts", async () => {
      const orgaOf = buildOrgaOf();
      const organisme = buildOrganisme(orgaOf);
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaOf));
      await organismesDb().insertOne(testDoc<IOrganisme>(organisme));
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(buildUser(orgaOf, { email: "alice@example.fr" })));

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(await connexionInvitationsDb().countDocuments({})).toBe(1);
      const invitation = await connexionInvitationsDb().findOne({ email: "alice@example.fr" });
      expect(invitation?.token).toMatch(/^[a-f0-9]{100}$/);
      expect(invitation?.source).toBe("tba-contacts");

      const lien = contacts[0].attributes.CFA_LIEN_CONNEXION_PERSONNALISE as string;
      expect(lien).toContain(`invitationToken=${invitation?.token}`);
    });

    it("idempotent : 2 syncs successives produisent le même token pour le même email", async () => {
      const orgaOf = buildOrgaOf();
      const organisme = buildOrganisme(orgaOf);
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaOf));
      await organismesDb().insertOne(testDoc<IOrganisme>(organisme));
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(buildUser(orgaOf, { email: "stable@example.fr" })));

      const first = await tbaContactsContactList.fetchContacts();
      const second = await tbaContactsContactList.fetchContacts();

      expect(first[0].attributes.CFA_LIEN_CONNEXION_PERSONNALISE).toBe(
        second[0].attributes.CFA_LIEN_CONNEXION_PERSONNALISE
      );
      expect(await connexionInvitationsDb().countDocuments({})).toBe(1);
    });
  });

  describe("fetchContacts - contacts génériques ML", () => {
    const enableMlGenericContacts = async () => {
      await brevoSyncSettingsDb().insertOne(
        testDoc<IBrevoSyncSettings>({
          key: "brevo-contact-sync",
          daily_full_sync_enabled: false,
          instant_sync_enabled: false,
          ml_generic_contacts_enabled: true,
        })
      );
    };

    const genericContacts = (contacts: { attributes: Record<string, unknown> }[]) =>
      contacts.filter((c) => c.attributes.ML_ADRESSE_GENERIQUE === true);

    it("désactivé par défaut : aucune adresse générique n'est produite", async () => {
      await organisationsDb().insertOne(
        testDoc<IOrganisation>(buildOrgaMl("ML NANTES", { email: "contact@ml-nantes.fr", activated_at: NOW }))
      );

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(0);
    });

    it("ML activée via `activated_at` : contact générique marqué CONFIRMED", async () => {
      await enableMlGenericContacts();
      const activatedAt = new Date("2026-02-01T08:00:00.000Z");
      const orgaMl = buildOrgaMl("ML NANTES", {
        email: "Contact@ML-Nantes.fr",
        activated_at: activatedAt,
        adresse: { region: "52", departement: "44", academie: "17", complete: "1 rue de Nantes 44000 NANTES" },
      });
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaMl));
      await missionLocaleStatsDb().insertOne(
        testDoc<IMissionLocaleStats>(buildMlStatsDoc(orgaMl._id, { total: 20, a_traiter: 5, traite: 15 })),
        { bypassDocumentValidation: true }
      );

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(1);
      expect(contacts[0]).toMatchObject({
        email: "contact@ml-nantes.fr",
        attributes: {
          ML_ADRESSE_GENERIQUE: true,
          STATUT_COMPTE_USER: "CONFIRMED",
          TYPE_ORGANISATION: "MISSION_LOCALE",
          ORGANISATION: "ML NANTES",
          ADRESSE: "1 rue de Nantes 44000 NANTES",
          DEPARTEMENT_NUM: "44",
          ML_DATE_ACTIVATION_ML: activatedAt,
          ML_NB_RUPTURANTS_TOTAL: 20,
          ML_NB_RUPTURANTS_TRAITES: 15,
          ML_POURCENTAGE_RUPTURANTS_TRAITES: 75,
        },
      });
    });

    // Le critère est un OU : l'inscription par invitation confirme un compte
    // sans jamais poser `activated_at` sur l'organisation.
    it("ML sans `activated_at` mais avec un compte confirmé : CONFIRMED, date repliée sur confirmed_at", async () => {
      await enableMlGenericContacts();
      const confirmedAt = new Date("2026-03-10T09:00:00.000Z");
      const { activated_at: _activatedAt, ...orgaMl } = buildOrgaMl("ML RENNES", { email: "contact@ml-rennes.fr" });
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaMl));
      await usersMigrationDb().insertOne(
        testDoc<IUsersMigration>(buildUser(orgaMl, { email: "agent@ml-rennes.fr", confirmed_at: confirmedAt }))
      );

      const contacts = await tbaContactsContactList.fetchContacts();

      const generiques = genericContacts(contacts);
      expect(generiques).toHaveLength(1);
      expect(generiques[0].attributes.STATUT_COMPTE_USER).toBe("CONFIRMED");
      expect(generiques[0].attributes.ML_DATE_ACTIVATION_ML).toEqual(confirmedAt);
    });

    it("ML ni activée ni pourvue d'un compte confirmé : statut vide", async () => {
      await enableMlGenericContacts();
      const { activated_at: _activatedAt, ...orgaMl } = buildOrgaMl("ML BREST", { email: "contact@ml-brest.fr" });
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaMl));
      await usersMigrationDb().insertOne(
        testDoc<IUsersMigration>(
          buildUser(orgaMl, { email: "agent@ml-brest.fr", account_status: "PENDING_ADMIN_VALIDATION" })
        )
      );

      const generiques = genericContacts(await tbaContactsContactList.fetchContacts());

      expect(generiques).toHaveLength(1);
      expect(generiques[0].attributes.STATUT_COMPTE_USER).toBeNull();
      expect(generiques[0].attributes.ML_DATE_ACTIVATION_ML).toBeNull();
    });

    it("exclut les ML dont l'adresse générique est vide ou absente", async () => {
      await enableMlGenericContacts();
      await organisationsDb().insertMany(
        testDocs<IOrganisation>([
          buildOrgaMl("ML SANS EMAIL", { activated_at: NOW }),
          buildOrgaMl("ML EMAIL VIDE", { email: "", activated_at: NOW }),
          buildOrgaMl("ML EMAIL NULL", { email: null, activated_at: NOW }),
        ])
      );

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(0);
    });

    // Brevo déduplique par email : il faut un gagnant déterministe, et c'est le
    // compte utilisateur, seul à porter les données nominatives.
    it("collision avec un compte utilisateur : un seul contact, celui du compte", async () => {
      await enableMlGenericContacts();
      const orgaMl = buildOrgaMl("ML LYON", { email: "Contact@ML-Lyon.fr", activated_at: NOW });
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaMl));
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(buildUser(orgaMl, { email: "contact@ml-lyon.fr" })));

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(1);
      expect(contacts[0].attributes.SOURCE_EMAIL).toBe("users_tba");
      expect(contacts[0].attributes.NOM).toBe("Dupont");
    });

    // Ces contacts préexistent dans Brevo avec des valeurs saisies par l'équipe :
    // un `null` les effacerait à chaque synchro quotidienne.
    it("omet les attributs nominatifs plutôt que de les mettre à null", async () => {
      await enableMlGenericContacts();
      await organisationsDb().insertOne(
        testDoc<IOrganisation>(buildOrgaMl("ML TOURS", { email: "contact@ml-tours.fr", activated_at: NOW }))
      );

      const [contact] = await tbaContactsContactList.fetchContacts();

      for (const attr of [
        // `SOURCE_EMAIL` : ces contacts viennent d'un import de l'équipe growth,
        // leur provenance d'origine doit survivre à la synchro.
        "SOURCE_EMAIL",
        "NOM",
        "PRENOM",
        "CIVILITE",
        "FONCTION",
        "TELEPHONE",
        "DATE_INSCRIPTION_USER_TBA",
        "DATE_DERNIERE_CONNEXION_USER_TBA",
        "CFA_ERP_CLIENT",
      ]) {
        expect(attr in contact.attributes).toBe(false);
      }
    });

    it("cohabite avec les contacts utilisateurs sans les altérer", async () => {
      await enableMlGenericContacts();
      const orgaMl = buildOrgaMl("ML ANGERS", { email: "contact@ml-angers.fr", activated_at: NOW });
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaMl));
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(buildUser(orgaMl, { email: "agent@ml-angers.fr" })));

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contacts).toHaveLength(2);
      expect(contacts.map((c) => c.attributes.ML_ADRESSE_GENERIQUE).sort()).toEqual([false, true]);
    });

    it("met les attributs de rôle CFA à null", async () => {
      await enableMlGenericContacts();
      const orgaMl = buildOrgaMl("ML BREST", { email: "contact@ml-brest.fr", activated_at: NOW });
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaMl));

      const [contact] = genericContacts(await tbaContactsContactList.fetchContacts());

      expect(contact.attributes.CFA_ROLE_COMPTE).toBeNull();
      expect(contact.attributes.CFA_A_INVITE_UN_MEMBRE).toBeNull();
    });
  });

  describe("fetchContacts - CFA_ROLE_COMPTE et CFA_A_INVITE_UN_MEMBRE", () => {
    const insertCfaOrganisation = async () => {
      const orgaOf = buildOrgaOf();
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaOf));
      await organismesDb().insertOne(testDoc<IOrganisme>(buildOrganisme(orgaOf)));
      return orgaOf;
    };

    const contactOf = (contacts: { email: string; attributes: Record<string, unknown> }[], email: string) =>
      contacts.find((c) => c.email === email)?.attributes;

    it("admin seul : rôle 'admin' et aucun membre invité", async () => {
      const orgaOf = await insertCfaOrganisation();
      await usersMigrationDb().insertOne(
        testDoc<IUsersMigration>(buildUser(orgaOf, { email: "admin@cfa.fr", organisation_role: "admin" }))
      );

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contactOf(contacts, "admin@cfa.fr")).toMatchObject({
        CFA_ROLE_COMPTE: "admin",
        CFA_A_INVITE_UN_MEMBRE: "non",
      });
    });

    it("membre invité confirmé : l'admin et le membre voient 'oui', le rôle du membre est 'membre'", async () => {
      const orgaOf = await insertCfaOrganisation();
      await usersMigrationDb().insertMany([
        testDoc<IUsersMigration>(buildUser(orgaOf, { email: "admin@cfa.fr", organisation_role: "admin" })),
        testDoc<IUsersMigration>(buildUser(orgaOf, { email: "membre@cfa.fr", organisation_role: "member" })),
      ]);

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contactOf(contacts, "admin@cfa.fr")).toMatchObject({
        CFA_ROLE_COMPTE: "admin",
        CFA_A_INVITE_UN_MEMBRE: "oui",
      });
      expect(contactOf(contacts, "membre@cfa.fr")).toMatchObject({
        CFA_ROLE_COMPTE: "membre",
        CFA_A_INVITE_UN_MEMBRE: "oui",
      });
    });

    it("compte historique sans rôle : rôle vide", async () => {
      const orgaOf = await insertCfaOrganisation();
      const ancien = buildUser(orgaOf, { email: "ancien@cfa.fr" });
      await usersMigrationDb().insertOne(testDoc<IUsersMigration>(ancien));
      await usersMigrationDb().updateOne({ _id: ancien._id }, { $unset: { organisation_role: "" } });

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contactOf(contacts, "ancien@cfa.fr")).toMatchObject({
        CFA_ROLE_COMPTE: null,
        CFA_A_INVITE_UN_MEMBRE: "non",
      });
    });

    it("un membre dont le compte n'est pas confirmé ne compte pas comme invité", async () => {
      const orgaOf = await insertCfaOrganisation();
      await usersMigrationDb().insertMany([
        testDoc<IUsersMigration>(buildUser(orgaOf, { email: "admin@cfa.fr", organisation_role: "admin" })),
        testDoc<IUsersMigration>(
          buildUser(orgaOf, {
            email: "attente@cfa.fr",
            organisation_role: "member",
            account_status: "PENDING_EMAIL_VALIDATION",
          })
        ),
      ]);

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contactOf(contacts, "admin@cfa.fr")?.CFA_A_INVITE_UN_MEMBRE).toBe("non");
    });

    it("un membre d'une autre organisation ne compte pas", async () => {
      const orgaA = await insertCfaOrganisation();
      const orgaB = await insertCfaOrganisation();
      await usersMigrationDb().insertMany([
        testDoc<IUsersMigration>(buildUser(orgaA, { email: "admin-a@cfa.fr", organisation_role: "admin" })),
        testDoc<IUsersMigration>(buildUser(orgaB, { email: "membre-b@cfa.fr", organisation_role: "member" })),
      ]);

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contactOf(contacts, "admin-a@cfa.fr")?.CFA_A_INVITE_UN_MEMBRE).toBe("non");
    });

    it("synchro unitaire : l'admin voit les membres invités hors du lot synchronisé", async () => {
      const orgaOf = await insertCfaOrganisation();
      const admin = buildUser(orgaOf, { email: "admin@cfa.fr", organisation_role: "admin" });
      await usersMigrationDb().insertMany([
        testDoc<IUsersMigration>(admin),
        testDoc<IUsersMigration>(buildUser(orgaOf, { email: "membre@cfa.fr", organisation_role: "member" })),
      ]);

      const contacts = await tbaContactsContactList.fetchContacts({ userIds: [admin._id] });

      expect(contacts).toHaveLength(1);
      expect(contacts[0].attributes.CFA_A_INVITE_UN_MEMBRE).toBe("oui");
    });

    it("un utilisateur non CFA a les deux attributs à null", async () => {
      const orgaMl = buildOrgaMl("ML LILLE");
      await organisationsDb().insertOne(testDoc<IOrganisation>(orgaMl));
      await usersMigrationDb().insertOne(
        testDoc<IUsersMigration>(buildUser(orgaMl, { email: "agent@ml.fr", organisation_role: "admin" }))
      );

      const contacts = await tbaContactsContactList.fetchContacts();

      expect(contactOf(contacts, "agent@ml.fr")).toMatchObject({
        CFA_ROLE_COMPTE: null,
        CFA_A_INVITE_UN_MEMBRE: null,
      });
    });
  });
});
