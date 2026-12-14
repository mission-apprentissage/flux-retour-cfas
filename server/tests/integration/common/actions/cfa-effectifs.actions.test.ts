import { ObjectId } from "mongodb";
import { SOURCE_APPRENANT, STATUT_APPRENANT } from "shared/constants";
import { IMissionLocaleEffectif, IOrganisationOrganismeFormation, SITUATION_ENUM } from "shared/models";
import type { IEffectif } from "shared/models/data/effectifs.model";
import type { IEffectifDECA } from "shared/models/data/effectifsDECA.model";
import type { IOrganisation } from "shared/models/data/organisations.model";
import type { IOrganisme } from "shared/models/data/organismes.model";
import { getAnneesScolaireListFromDate } from "shared/utils";
import { describe, it, beforeEach, expect } from "vitest";

import {
  getCfaEffectifs,
  getCfaEffectifDetail,
  declareCfaEffectifRupture,
} from "@/common/actions/cfa/cfa-effectifs.actions";
import {
  effectifsDb,
  effectifsDECADb,
  missionLocaleEffectifsDb,
  organisationsDb,
  organismesDb,
} from "@/common/model/collections";
import { createSampleEffectif, createRandomOrganisme } from "@tests/data/randomizedSample";
import { useMongo } from "@tests/jest/setupMongo";
import { DeepPartial, id, testDoc, testDocs } from "@tests/utils/testUtils";

const ANNEE_SCOLAIRE = getAnneesScolaireListFromDate(new Date())[0];
const organismeId = new ObjectId(id(1));
const mlOrganisationId = new ObjectId(id(2));
const userId = new ObjectId(id(3));

const sampleOrganisme = {
  _id: organismeId,
  ...createRandomOrganisme({ siret: "19040492100016" }),
};

const organisation: IOrganisationOrganismeFormation = {
  _id: new ObjectId(id(10)),
  type: "ORGANISME_FORMATION",
  siret: "19040492100016",
  uai: null,
  organisme_id: organismeId.toString(),
  created_at: new Date(),
};

const defaultParams = {
  page: 1,
  limit: 20,
  sort: "nom",
  order: "asc" as const,
};

async function insertEffectif({ apprenant, ...params }: Parameters<typeof createSampleEffectif>[0] = {}) {
  const effectifId = new ObjectId();
  const effectif = {
    _id: effectifId,
    ...(await createSampleEffectif({
      organisme: sampleOrganisme,
      annee_scolaire: ANNEE_SCOLAIRE,
      apprenant: {
        date_de_naissance: new Date(new Date().getFullYear() - 20, 0, 1),
        ...apprenant,
      },
      ...params,
    })),
  };
  await effectifsDb().insertOne(effectif);
  return effectif;
}

async function insertDecaEffectif(apprenant: Partial<IEffectif["apprenant"]>) {
  const decaEffectif = {
    _id: new ObjectId(),
    deca_raw_id: new ObjectId(),
    ...(await createSampleEffectif({
      organisme: sampleOrganisme,
      annee_scolaire: ANNEE_SCOLAIRE,
      apprenant,
      source: SOURCE_APPRENANT.DECA,
    })),
    is_deca_compatible: true,
  };
  await effectifsDECADb().insertOne(testDoc<IEffectifDECA>(decaEffectif));
  return decaEffectif;
}

function createMlEffectifDoc(effectif: IEffectif, overrides: DeepPartial<IMissionLocaleEffectif> = {}) {
  return {
    _id: new ObjectId(),
    mission_locale_id: mlOrganisationId,
    effectif_id: effectif._id,
    effectif_snapshot: { ...effectif, organisme_id: organismeId },
    effectif_snapshot_date: new Date(),
    date_rupture: null,
    created_at: new Date(),
    current_status: { value: null, date: null },
    brevo: { token: null, token_created_at: null },
    ...overrides,
  };
}

describe("CFA Effectifs Actions", () => {
  useMongo();

  beforeEach(async () => {
    await effectifsDb().deleteMany({});
    await effectifsDECADb().deleteMany({});
    await missionLocaleEffectifsDb().deleteMany({});
    await organisationsDb().deleteMany({});
    await organismesDb().deleteMany({});
    await organismesDb().insertOne(sampleOrganisme);
  });

  describe("getCfaEffectifs", () => {
    it("retourne les effectifs paginés", async () => {
      await insertEffectif({ apprenant: { nom: "DUPONT", prenom: "Jean" } });
      await insertEffectif({ apprenant: { nom: "MARTIN", prenom: "Pierre" } });
      await insertEffectif({ apprenant: { nom: "DURAND", prenom: "Marie" } });

      const result = await getCfaEffectifs(organisation, false, { ...defaultParams, limit: 2 });

      expect(result.pagination.total).toBe(3);
      expect(result.pagination.totalPages).toBe(2);
      expect(result.effectifs).toHaveLength(2);
    });

    it("filtre par recherche sur le nom", async () => {
      await insertEffectif({ apprenant: { nom: "DUPONT", prenom: "Jean" } });
      await insertEffectif({ apprenant: { nom: "MARTIN", prenom: "Pierre" } });

      const result = await getCfaEffectifs(organisation, false, { ...defaultParams, search: "DUPONT" });

      expect(result.pagination.total).toBe(1);
      expect(result.effectifs[0].nom).toBe("DUPONT");
    });

    it("filtre par recherche multi-mots (prénom + nom)", async () => {
      await insertEffectif({ apprenant: { nom: "DUPONT", prenom: "Jean" } });
      await insertEffectif({ apprenant: { nom: "MARTIN", prenom: "Pierre" } });

      const result = await getCfaEffectifs(organisation, false, { ...defaultParams, search: "Jean DUPONT" });

      expect(result.pagination.total).toBe(1);
      expect(result.effectifs[0].nom).toBe("DUPONT");
      expect(result.effectifs[0].prenom).toBe("Jean");
    });

    it("filtre par recherche multi-mots dans l'ordre inverse (nom + prénom)", async () => {
      await insertEffectif({ apprenant: { nom: "DUPONT", prenom: "Jean" } });
      await insertEffectif({ apprenant: { nom: "MARTIN", prenom: "Pierre" } });

      const result = await getCfaEffectifs(organisation, false, { ...defaultParams, search: "DUPONT Jean" });

      expect(result.pagination.total).toBe(1);
      expect(result.effectifs[0].nom).toBe("DUPONT");
    });

    it("filtre par recherche partielle multi-mots", async () => {
      await insertEffectif({ apprenant: { nom: "DUPONT", prenom: "Jean" } });
      await insertEffectif({ apprenant: { nom: "MARTIN", prenom: "Pierre" } });

      const result = await getCfaEffectifs(organisation, false, { ...defaultParams, search: "Jea DUP" });

      expect(result.pagination.total).toBe(1);
      expect(result.effectifs[0].nom).toBe("DUPONT");
    });

    it("expose la situation « rupture » pour une rupture déclarée par le CFA", async () => {
      const ruptureEffectif = await insertEffectif({ apprenant: { nom: "RUPTURE", prenom: "Test" } });
      await insertEffectif({ apprenant: { nom: "ZNORMAL", prenom: "Test" } });

      await missionLocaleEffectifsDb().insertOne(
        testDoc<IMissionLocaleEffectif>(
          createMlEffectifDoc(ruptureEffectif, {
            cfa_rupture_declaration: {
              date_rupture: new Date(),
              declared_at: new Date(),
              declared_by: userId,
            },
          })
        )
      );

      const result = await getCfaEffectifs(organisation, false, defaultParams);

      expect(result.pagination.total).toBe(2);
      const rupture = result.effectifs.find((e) => e.nom === "RUPTURE");
      expect(rupture?.en_rupture).toBe(true);
    });

    it("expose la Mission Locale de rattachement du dossier ML", async () => {
      const effectif = await insertEffectif({ apprenant: { nom: "DUPONT", prenom: "Jean" } });
      await organisationsDb().insertOne(
        testDoc<IOrganisation>({
          _id: mlOrganisationId,
          type: "MISSION_LOCALE",
          nom: "TECHNOWEST",
          ml_id: 4242,
          adresse: { commune: "Mérignac" },
          created_at: new Date(),
        })
      );
      await missionLocaleEffectifsDb().insertOne(testDoc<IMissionLocaleEffectif>(createMlEffectifDoc(effectif)));

      const result = await getCfaEffectifs(organisation, false, defaultParams);

      expect(result.effectifs[0].mission_locale).toEqual({ nom: "TECHNOWEST", commune: "Mérignac" });
    });

    it("trie sur le nom de la Mission Locale", async () => {
      const secondMlId = new ObjectId(id(4));
      await organisationsDb().insertMany(
        testDocs<IOrganisation>([
          {
            _id: mlOrganisationId,
            type: "MISSION_LOCALE",
            nom: "ZORRO",
            ml_id: 4242,
            adresse: { commune: "Mérignac" },
            created_at: new Date(),
          },
          {
            _id: secondMlId,
            type: "MISSION_LOCALE",
            nom: "ALPHA",
            ml_id: 4243,
            adresse: { commune: "Albi" },
            created_at: new Date(),
          },
        ])
      );

      const premier = await insertEffectif({ apprenant: { nom: "AAA", prenom: "Test" } });
      const second = await insertEffectif({ apprenant: { nom: "BBB", prenom: "Test" } });
      await missionLocaleEffectifsDb().insertMany(
        testDocs<IMissionLocaleEffectif>([
          createMlEffectifDoc(premier),
          { ...createMlEffectifDoc(second), mission_locale_id: secondMlId },
        ])
      );

      const result = await getCfaEffectifs(organisation, false, { ...defaultParams, sort: "mission_locale" });

      expect(result.effectifs.map((e) => e.mission_locale?.nom)).toEqual(["ALPHA", "ZORRO"]);
    });

    it("accepte encore le tri en_rupture servant la recherche du tableau de bord", async () => {
      const ruptureEffectif = await insertEffectif({ apprenant: { nom: "AAA", prenom: "Test" } });
      await insertEffectif({ apprenant: { nom: "BBB", prenom: "Test" } });
      await missionLocaleEffectifsDb().insertOne(
        testDoc<IMissionLocaleEffectif>(
          createMlEffectifDoc(ruptureEffectif, {
            cfa_rupture_declaration: { date_rupture: new Date(), declared_at: new Date(), declared_by: userId },
          })
        )
      );

      const result = await getCfaEffectifs(organisation, false, {
        ...defaultParams,
        sort: "en_rupture",
        order: "desc",
      });

      expect(result.effectifs[0].en_rupture).toBe(true);
    });

    it("filtre par formation", async () => {
      await insertEffectif({
        apprenant: { nom: "A", prenom: "Test" },
        formation: { libelle_long: "BTS Informatique" },
      });
      await insertEffectif({
        apprenant: { nom: "B", prenom: "Test" },
        formation: { libelle_long: "CAP Boulangerie" },
      });

      const result = await getCfaEffectifs(organisation, false, { ...defaultParams, formation: "BTS Informatique" });

      expect(result.pagination.total).toBe(1);
      expect(result.effectifs[0].libelle_formation).toBe("BTS Informatique");
    });

    it("retourne la liste des formations dans les filtres", async () => {
      await insertEffectif({
        apprenant: { nom: "A", prenom: "Test" },
        formation: { libelle_long: "BTS Informatique" },
      });
      await insertEffectif({
        apprenant: { nom: "B", prenom: "Test" },
        formation: { libelle_long: "CAP Boulangerie" },
      });

      const result = await getCfaEffectifs(organisation, false, defaultParams);

      expect(result.filters.formations).toContain("BTS Informatique");
      expect(result.filters.formations).toContain("CAP Boulangerie");
    });

    it("marque les effectifs de moins de 16 ans et de 26 ans ou plus", async () => {
      await insertEffectif({
        apprenant: { nom: "JEUNE", prenom: "Test", date_de_naissance: new Date(new Date().getFullYear() - 14, 0, 1) },
      });
      await insertEffectif({
        apprenant: {
          nom: "DANSCIBLE",
          prenom: "Test",
          date_de_naissance: new Date(new Date().getFullYear() - 20, 0, 1),
        },
      });
      await insertEffectif({
        apprenant: { nom: "AGE", prenom: "Test", date_de_naissance: new Date(new Date().getFullYear() - 30, 0, 1) },
      });
      const vingtCinqAns = new Date();
      vingtCinqAns.setFullYear(vingtCinqAns.getFullYear() - 25, vingtCinqAns.getMonth() - 6);
      await insertEffectif({
        apprenant: { nom: "VINGTCINQ", prenom: "Test", date_de_naissance: vingtCinqAns, rqth: false },
      });

      const result = await getCfaEffectifs(organisation, false, defaultParams);

      expect(result.pagination.total).toBe(4);
      const byNom = Object.fromEntries(result.effectifs.map((e) => [e.nom, e]));
      expect(byNom.JEUNE.is_moins_16).toBe(true);
      expect(byNom.JEUNE.is_plus_25).toBe(false);
      expect(byNom.DANSCIBLE.is_moins_16).toBe(false);
      expect(byNom.DANSCIBLE.is_plus_25).toBe(false);
      expect(byNom.AGE.is_moins_16).toBe(false);
      expect(byNom.AGE.is_plus_25).toBe(true);
      expect(byNom.VINGTCINQ.is_plus_25).toBe(false);
    });

    it("date_rupture remontée pour un effectif ABANDON avec contrat rupturé", async () => {
      // Avant fix : pipeline ne remontait date_rupture que si en_cours = RUPTURANT.
      // Cas Ines HALAILI : ABANDON (rupture > 180j) mais contrat a une date_rupture.
      const ruptureDate = new Date("2025-09-01");
      const effectif = await insertEffectif({
        apprenant: { nom: "HALAILI_TEST", prenom: "Ines" },
        contrats: [{ date_rupture: ruptureDate, date_debut: new Date("2024-09-01"), date_fin: new Date("2026-08-31") }],
        _computed: { statut: { en_cours: "ABANDON", parcours: [] } },
      });

      const result = await getCfaEffectifs(organisation, false, defaultParams);

      const match = result.effectifs.find((e) => e.id?.toString() === effectif._id.toString());
      expect(match).toBeDefined();
      expect(match?.date_rupture).toEqual(ruptureDate);
    });

    it("date_rupture fallback sur ml_doc.date_rupture si effectif live n'a pas de rupture", async () => {
      // Cas Denovan JACCOB : effectif re-ingéré sans rupture (contrat sans date_rupture),
      // mais ml_doc.date_rupture garde la trace de la rupture précédente.
      const ruptureSnapshot = new Date("2025-09-02");
      const effectif = await insertEffectif({
        apprenant: { nom: "JACCOB_TEST", prenom: "Denovan" },
        contrats: [{ date_debut: new Date("2024-09-01"), date_fin: new Date("2026-08-31") }],
        _computed: { statut: { en_cours: "ABANDON", parcours: [] } },
      });
      await missionLocaleEffectifsDb().insertOne(
        testDoc<IMissionLocaleEffectif>(
          createMlEffectifDoc(effectif, {
            date_rupture: ruptureSnapshot,
            situation: SITUATION_ENUM.NE_VEUT_PAS_ACCOMPAGNEMENT,
          })
        )
      );

      const result = await getCfaEffectifs(organisation, false, defaultParams);

      const match = result.effectifs.find((e) => e.id?.toString() === effectif._id.toString());
      expect(match).toBeDefined();
      expect(match?.date_rupture).toEqual(ruptureSnapshot);
    });

    it("déduplique ERP/DECA en priorité ERP", async () => {
      const ddn = new Date(2000, 5, 15);
      await insertEffectif({
        apprenant: { nom: "DUPONT", prenom: "Jean", date_de_naissance: ddn },
        source: "ERP",
      });
      const decaEffectif = {
        _id: new ObjectId(),
        deca_raw_id: new ObjectId(),
        ...(await createSampleEffectif({
          organisme: sampleOrganisme,
          annee_scolaire: ANNEE_SCOLAIRE,
          apprenant: { nom: "DUPONT", prenom: "Jean", date_de_naissance: ddn },
          source: SOURCE_APPRENANT.DECA,
        })),
      };
      await effectifsDECADb().insertOne(testDoc<IEffectifDECA>(decaEffectif));

      const result = await getCfaEffectifs(organisation, true, defaultParams);

      expect(result.pagination.total).toBe(1);
      expect(result.effectifs[0].source).toBe("effectifs");
    });

    it("déduplique ERP/DECA quand l'ERP stocke la date de naissance la veille à 22h ou 23h UTC", async () => {
      await insertEffectif({
        apprenant: { nom: "ETE", prenom: "Jean", date_de_naissance: new Date("2008-08-07T22:00:00.000Z") },
      });
      await insertDecaEffectif({ nom: "ETE", prenom: "Jean", date_de_naissance: new Date("2008-08-08T00:00:00.000Z") });
      await insertEffectif({
        apprenant: { nom: "HIVER", prenom: "Jean", date_de_naissance: new Date("2008-01-14T23:00:00.000Z") },
      });
      await insertDecaEffectif({
        nom: "HIVER",
        prenom: "Jean",
        date_de_naissance: new Date("2008-01-15T00:00:00.000Z"),
      });

      const result = await getCfaEffectifs(organisation, true, defaultParams);

      expect(result.pagination.total).toBe(2);
      expect(result.effectifs.map((e) => e.source)).toEqual(["effectifs", "effectifs"]);
    });

    it("déduplique ERP/DECA malgré les séparateurs des noms composés", async () => {
      const ddn = new Date("2008-08-08T00:00:00.000Z");
      await insertEffectif({ apprenant: { nom: "ROUSSEAU--CHAUVET", prenom: "Léa", date_de_naissance: ddn } });
      await insertDecaEffectif({ nom: "ROUSSEAU-CHAUVET", prenom: "Lea", date_de_naissance: ddn });
      await insertEffectif({ apprenant: { nom: "LOUET - LE CAM", prenom: "Jean-Marc", date_de_naissance: ddn } });
      await insertDecaEffectif({ nom: "LOUET LE CAM", prenom: "Jean Marc", date_de_naissance: ddn });

      const result = await getCfaEffectifs(organisation, true, defaultParams);

      expect(result.pagination.total).toBe(2);
      expect(result.effectifs.map((e) => e.source)).toEqual(["effectifs", "effectifs"]);
    });

    it("ne fusionne pas deux dates de naissance à un jour d'écart", async () => {
      await insertEffectif({
        apprenant: { nom: "DUPONT", prenom: "Jean", date_de_naissance: new Date("2008-08-07T00:00:00.000Z") },
      });
      await insertDecaEffectif({
        nom: "DUPONT",
        prenom: "Jean",
        date_de_naissance: new Date("2008-08-08T00:00:00.000Z"),
      });

      const result = await getCfaEffectifs(organisation, true, defaultParams);

      expect(result.pagination.total).toBe(2);
    });

    it("porte sur la ligne ERP le statut du dossier ML rattaché au seul jumeau DECA", async () => {
      const erpEffectif = await insertEffectif({
        apprenant: { nom: "ROUSSEAU--CHAUVET", prenom: "Léa", date_de_naissance: new Date("2008-08-07T22:00:00.000Z") },
      });
      const apprenantDeca = {
        nom: "ROUSSEAU-CHAUVET",
        prenom: "Lea",
        date_de_naissance: new Date("2008-08-08T00:00:00.000Z"),
      };
      const decaEffectif = await insertDecaEffectif(apprenantDeca);
      await missionLocaleEffectifsDb().insertOne(
        testDoc<IMissionLocaleEffectif>(
          createMlEffectifDoc(testDoc<IEffectif>(decaEffectif), {
            identifiant_normalise: apprenantDeca,
            organisme_data: { acc_conjoint: true },
            soft_deleted: false,
          })
        )
      );

      const result = await getCfaEffectifs(organisation, true, defaultParams);

      expect(result.effectifs).toHaveLength(1);
      expect(result.effectifs[0]).toMatchObject({ id: erpEffectif._id, collab_status: "collab_demandee" });
    });

    it("répond quand une date de naissance est stockée en chaîne", async () => {
      const effectif = await createSampleEffectif({
        organisme: sampleOrganisme,
        annee_scolaire: ANNEE_SCOLAIRE,
        apprenant: { nom: "CHAINE", prenom: "Jean" },
      });
      await effectifsDb().insertOne(
        { ...effectif, apprenant: { ...effectif.apprenant, date_de_naissance: "2008-08-08" } } as unknown as IEffectif,
        { bypassDocumentValidation: true }
      );

      const result = await getCfaEffectifs(organisation, true, defaultParams);

      expect(result.effectifs).toHaveLength(1);
      expect(result.effectifs[0].nom).toBe("CHAINE");
    });

    it("garde l'id du jumeau ERP mis à jour le plus récemment, d'un appel à l'autre", async () => {
      const apprenant = { nom: "JUMEAU", prenom: "Jean", date_de_naissance: new Date("2008-08-08T00:00:00.000Z") };
      await insertEffectif({ apprenant, updated_at: new Date("2025-01-01T00:00:00.000Z") });
      const recent = await insertEffectif({ apprenant, updated_at: new Date("2026-01-01T00:00:00.000Z") });

      const premier = await getCfaEffectifs(organisation, false, defaultParams);
      const second = await getCfaEffectifs(organisation, false, defaultParams);

      expect(premier.effectifs).toHaveLength(1);
      expect(premier.effectifs[0].id).toEqual(recent._id);
      expect(second.effectifs[0].id).toEqual(recent._id);
    });

    it("fallback identifiant scopé famille : remonte un ml record d'un organisme apparenté", async () => {
      const rOrgId = new ObjectId(id(40));
      const rOrgSiret = "13002374000439";
      const rOrg = {
        _id: rOrgId,
        ...createRandomOrganisme(),
        organismesFormateurs: [{ _id: organismeId, siret: sampleOrganisme.siret }],
      };
      rOrg.siret = rOrgSiret;
      await organismesDb().insertOne(testDoc<IOrganisme>(rOrg));
      await organismesDb().updateOne(
        { _id: organismeId },
        { $set: { organismesResponsables: [{ _id: rOrgId, siret: rOrgSiret }] } }
      );

      const ddn = new Date(2005, 5, 15);
      const apprenantBase = { nom: "TESTNOM_A", prenom: "Prenoma", date_de_naissance: ddn };

      const otherEffectifId = new ObjectId();
      const otherEffectif = {
        _id: otherEffectifId,
        ...(await createSampleEffectif({
          organisme: rOrg,
          annee_scolaire: ANNEE_SCOLAIRE,
          apprenant: apprenantBase,
        })),
        organisme_id: rOrgId,
      };
      await effectifsDb().insertOne(testDoc<IEffectif>(otherEffectif));

      const mlRecord = createMlEffectifDoc(otherEffectif, {
        effectif_snapshot: { ...otherEffectif, organisme_id: rOrgId },
        identifiant_normalise: apprenantBase,
        situation: SITUATION_ENUM.RDV_PRIS,
        soft_deleted: false,
      });
      await missionLocaleEffectifsDb().insertOne(testDoc<IMissionLocaleEffectif>(mlRecord));

      const ownEffectif = await insertEffectif({ apprenant: apprenantBase });

      const result = await getCfaEffectifs(organisation, false, defaultParams);

      const match = result.effectifs.find((e) => e.id?.toString() === ownEffectif._id.toString());
      expect(match).toBeDefined();
      // Dossier hors-collab (acc_conjoint absent) sur lequel la ML a agi → "Contacté par la ML — Hors collab".
      // Un statut non-default prouve que le fallback identifiant a matché (sinon default demarrer_collab).
      expect(match?.collab_status).toBe("contacte_par_ml_hors_collab");
    });

    it("affiche comme contacté par la ML un dossier qualifié non joint, et « démarrer » sans qualification", async () => {
      const qualifie = await insertEffectif({ apprenant: { nom: "QUALIFIE", prenom: "Jeune" } });
      const sansQualif = await insertEffectif({ apprenant: { nom: "SANSQUALIF", prenom: "Jeune" } });
      await missionLocaleEffectifsDb().insertMany(
        testDocs<IMissionLocaleEffectif>([
          createMlEffectifDoc(qualifie, { situation: SITUATION_ENUM.COORDONNEES_INCORRECT, soft_deleted: false }),
          createMlEffectifDoc(sansQualif, { soft_deleted: false }),
        ])
      );

      const result = await getCfaEffectifs(organisation, false, defaultParams);

      const statut = (effectifId: ObjectId) =>
        result.effectifs.find((e) => e.id?.toString() === effectifId.toString())?.collab_status;
      expect(statut(qualifie._id)).toBe("contacte_par_ml_hors_collab");
      expect(statut(sansQualif._id)).toBe("demarrer_collab");
    });

    it("fallback identifiant : ne matche PAS un ml record hors famille", async () => {
      const strangerOrgId = new ObjectId(id(45));
      const strangerOrg = {
        _id: strangerOrgId,
        ...createRandomOrganisme(),
      };
      await organismesDb().insertOne(testDoc<IOrganisme>(strangerOrg));

      const ddn = new Date(2005, 5, 15);
      const apprenantBase = { nom: "TESTNOM_B", prenom: "Prenomb", date_de_naissance: ddn };

      const strangerEffectifId = new ObjectId();
      const strangerEffectif = {
        _id: strangerEffectifId,
        ...(await createSampleEffectif({
          organisme: strangerOrg,
          annee_scolaire: ANNEE_SCOLAIRE,
          apprenant: apprenantBase,
        })),
        organisme_id: strangerOrgId,
      };
      await effectifsDb().insertOne(testDoc<IEffectif>(strangerEffectif));

      const mlRecord = createMlEffectifDoc(strangerEffectif, {
        effectif_snapshot: { ...strangerEffectif, organisme_id: strangerOrgId },
        identifiant_normalise: apprenantBase,
        situation: SITUATION_ENUM.CHERCHE_CONTRAT,
        soft_deleted: false,
      });
      await missionLocaleEffectifsDb().insertOne(testDoc<IMissionLocaleEffectif>(mlRecord));

      const ownEffectif = await insertEffectif({ apprenant: apprenantBase });

      const result = await getCfaEffectifs(organisation, false, defaultParams);

      const match = result.effectifs.find((e) => e.id?.toString() === ownEffectif._id.toString());
      expect(match).toBeDefined();
      expect(match?.collab_status).toBe("demarrer_collab");
    });
  });

  describe("getCfaEffectifDetail", () => {
    it("renvoie le même statut de collaboration que les listes", async () => {
      const sansDossier = await insertEffectif({ apprenant: { nom: "SANSDOSSIER", prenom: "Jeune" } });
      const horsCollab = await insertEffectif({ apprenant: { nom: "HORSCOLLAB", prenom: "Jeune" } });
      const demandee = await insertEffectif({ apprenant: { nom: "DEMANDEE", prenom: "Jeune" } });
      const traitee = await insertEffectif({ apprenant: { nom: "TRAITEE", prenom: "Jeune" } });
      await missionLocaleEffectifsDb().insertMany(
        testDocs<IMissionLocaleEffectif>([
          createMlEffectifDoc(horsCollab, { situation: SITUATION_ENUM.COORDONNEES_INCORRECT }),
          createMlEffectifDoc(demandee, { organisme_data: { acc_conjoint: true } }),
          createMlEffectifDoc(traitee, { situation: SITUATION_ENUM.RDV_PRIS, organisme_data: { acc_conjoint: true } }),
        ])
      );

      const statut = async (effectif: IEffectif) =>
        (await getCfaEffectifDetail(organismeId, effectif._id.toString())).effectif;
      expect(await statut(sansDossier)).toMatchObject({ collab_status: "demarrer_collab" });
      expect(await statut(horsCollab)).toMatchObject({ collab_status: "contacte_par_ml_hors_collab" });
      expect(await statut(demandee)).toMatchObject({ collab_status: "collab_demandee" });
      expect(await statut(traitee)).toMatchObject({ collab_status: "traite_par_ml" });
    });

    it("retourne les données depuis missionLocaleEffectif si présent", async () => {
      const effectif = await insertEffectif({ apprenant: { nom: "DUPONT", prenom: "Jean" } });
      await missionLocaleEffectifsDb().insertOne(testDoc<IMissionLocaleEffectif>(createMlEffectifDoc(effectif)));

      const result = await getCfaEffectifDetail(organismeId, effectif._id.toString());

      expect(result.effectif.id).toEqual(effectif._id);
      expect(result.effectif.nom).toBe("DUPONT");
      expect(result.effectif.prenom).toBe("Jean");
      expect(result.currentIndex).toBe(0);
      expect(result.total).toBe(1);
    });

    it("signale le nouveau contrat du jeune et sa date de début", async () => {
      const debutContrat = new Date("2026-09-01T00:00:00.000Z");
      const enContrat = await insertEffectif({ apprenant: { nom: "ENCONTRAT", prenom: "Jeune" } });
      const declare = await insertEffectif({ apprenant: { nom: "DECLARE", prenom: "Jeune" } });
      await missionLocaleEffectifsDb().insertMany(
        testDocs<IMissionLocaleEffectif>([
          createMlEffectifDoc(enContrat, {
            current_status: { value: STATUT_APPRENANT.APPRENTI, date: debutContrat },
            organisme_data: { acc_conjoint: true },
          }),
          createMlEffectifDoc(declare, {
            current_status: { value: STATUT_APPRENANT.APPRENTI, date: debutContrat },
            cfa_rupture_declaration: {
              date_rupture: new Date("2026-09-10T00:00:00.000Z"),
              declared_at: new Date(),
              declared_by: new ObjectId(),
            },
          }),
        ])
      );

      const fiche = async (effectif: IEffectif) =>
        (await getCfaEffectifDetail(organismeId, effectif._id.toString())).effectif;
      expect(await fiche(enContrat)).toMatchObject({
        nouveau_contrat: true,
        current_status: { value: STATUT_APPRENANT.APPRENTI, date: debutContrat },
      });
      expect(await fiche(declare)).toMatchObject({ nouveau_contrat: false });
    });

    it("retourne les données depuis effectifs si pas de missionLocaleEffectif", async () => {
      const effectif = await insertEffectif({ apprenant: { nom: "MARTIN", prenom: "Pierre" } });

      const result = await getCfaEffectifDetail(organismeId, effectif._id.toString());

      expect(result.effectif.id).toEqual(effectif._id);
      expect(result.effectif.nom).toBe("MARTIN");
      expect(result.effectif.date_rupture).toBeNull();
    });

    it("résout la mission locale de rattachement sans dossier existant", async () => {
      await organisationsDb().insertOne(
        testDoc<IOrganisation>({
          _id: mlOrganisationId,
          type: "MISSION_LOCALE",
          ml_id: 337,
          nom: "ML de rattachement",
          adresse: { commune: "Paris", code_postal: "75001" },
          created_at: new Date(),
        })
      );
      const effectif = await insertEffectif({
        apprenant: { nom: "SANSDOSSIER", prenom: "Test", adresse: { mission_locale_id: 337 } },
      });

      const result = await getCfaEffectifDetail(organismeId, effectif._id.toString());

      expect(result.effectif.mission_locale_organisation?.nom).toBe("ML de rattachement");
      expect(result.effectif.mission_locale_organisation?.adresse?.commune).toBe("Paris");
    });

    it("laisse la mission locale nulle si la zone du jeune est inconnue", async () => {
      const effectif = await insertEffectif({
        apprenant: { nom: "SANSZONE", prenom: "Test", adresse: {} },
      });

      const result = await getCfaEffectifDetail(organismeId, effectif._id.toString());

      expect(result.effectif.mission_locale_organisation).toBeNull();
    });

    it("retourne les données depuis effectifsDECA si absent des autres collections", async () => {
      const decaEffectif = {
        _id: new ObjectId(),
        deca_raw_id: new ObjectId(),
        ...(await createSampleEffectif({
          organisme: sampleOrganisme,
          annee_scolaire: ANNEE_SCOLAIRE,
          apprenant: { nom: "DURAND", prenom: "Marie" },
        })),
        organisme_id: organismeId,
      };
      await effectifsDECADb().insertOne(testDoc<IEffectifDECA>(decaEffectif));

      const result = await getCfaEffectifDetail(organismeId, decaEffectif._id.toString());

      expect(result.effectif.id).toEqual(decaEffectif._id);
      expect(result.effectif.nom).toBe("DURAND");
      expect(result.effectif.date_rupture).toBeNull();
    });

    it("throw 404 si effectif non trouvé", async () => {
      await expect(getCfaEffectifDetail(organismeId, new ObjectId().toString())).rejects.toThrow("Effectif not found");
    });

    it("fallback identifiant + famille : remonte un ml record d'un organisme apparenté", async () => {
      const rOrgId = new ObjectId(id(40));
      const rOrgSiret = "13002374000439";
      const rOrg = {
        _id: rOrgId,
        ...createRandomOrganisme(),
        organismesFormateurs: [{ _id: organismeId, siret: sampleOrganisme.siret }],
      };
      rOrg.siret = rOrgSiret;
      await organismesDb().insertOne(testDoc<IOrganisme>(rOrg));
      await organismesDb().updateOne(
        { _id: organismeId },
        { $set: { organismesResponsables: [{ _id: rOrgId, siret: rOrgSiret }] } }
      );

      const ddn = new Date("2005-06-15T00:00:00.000Z");
      const apprenantBase = { nom: "TESTNOM_A", prenom: "Prenoma", date_de_naissance: ddn };

      const otherEffectifId = new ObjectId();
      const otherEffectif = {
        _id: otherEffectifId,
        ...(await createSampleEffectif({
          organisme: rOrg,
          annee_scolaire: ANNEE_SCOLAIRE,
          apprenant: apprenantBase,
        })),
        organisme_id: rOrgId,
      };
      await effectifsDb().insertOne(testDoc<IEffectif>(otherEffectif));

      const mlRecord = createMlEffectifDoc(otherEffectif, {
        effectif_snapshot: { ...otherEffectif, organisme_id: rOrgId },
        identifiant_normalise: apprenantBase,
        situation: SITUATION_ENUM.INJOIGNABLE_APRES_RELANCES,
        commentaires: "déjà traité par la ML",
        soft_deleted: false,
      });
      await missionLocaleEffectifsDb().insertOne(testDoc<IMissionLocaleEffectif>(mlRecord));

      const ownEffectif = await insertEffectif({ apprenant: apprenantBase });

      const result = await getCfaEffectifDetail(organismeId, ownEffectif._id.toString());

      expect(result.effectif).toMatchObject({
        situation: { situation: "INJOIGNABLE_APRES_RELANCES", commentaires: "déjà traité par la ML" },
      });
    });

    it("affiche sur la fiche ERP le dossier ML du jumeau DECA, nom composé compris", async () => {
      const erpEffectif = await insertEffectif({
        apprenant: { nom: "ROUSSEAU--CHAUVET", prenom: "Léa", date_de_naissance: new Date("2008-08-07T22:00:00.000Z") },
      });
      const apprenantDeca = {
        nom: "ROUSSEAU-CHAUVET",
        prenom: "Lea",
        date_de_naissance: new Date("2008-08-08T00:00:00.000Z"),
      };
      const decaEffectif = await insertDecaEffectif(apprenantDeca);
      await missionLocaleEffectifsDb().insertOne(
        testDoc<IMissionLocaleEffectif>(
          createMlEffectifDoc(testDoc<IEffectif>(decaEffectif), {
            identifiant_normalise: apprenantDeca,
            organisme_data: { acc_conjoint: true },
            soft_deleted: false,
          })
        )
      );

      const result = await getCfaEffectifDetail(organismeId, erpEffectif._id.toString());

      expect(result.effectif).toMatchObject({ id: decaEffectif._id, collab_status: "collab_demandee" });
    });

    it("affiche le dossier ML du jumeau DECA malgré une lettre hors ASCII dans le nom", async () => {
      const erpEffectif = await insertEffectif({
        apprenant: { nom: "Doğan", prenom: "ayşe", date_de_naissance: new Date("2008-03-02T00:00:00.000Z") },
      });
      const decaEffectif = await insertDecaEffectif({
        nom: "DOĞAN",
        prenom: "Ayşe",
        date_de_naissance: new Date("2008-03-02T00:00:00.000Z"),
      });
      await missionLocaleEffectifsDb().insertOne(
        testDoc<IMissionLocaleEffectif>(
          createMlEffectifDoc(testDoc<IEffectif>(decaEffectif), {
            identifiant_normalise: { nom: "DOĞAN", prenom: "Ayşe", date_de_naissance: new Date("2008-03-02") },
            soft_deleted: false,
          })
        )
      );

      const result = await getCfaEffectifDetail(organismeId, erpEffectif._id.toString());

      expect(result.effectif).toMatchObject({ id: decaEffectif._id });
    });

    it("affiche le dossier ML du jumeau DECA pour une lettre absente des tables de dédup", async () => {
      const erpEffectif = await insertEffectif({
        apprenant: { nom: "Nguyễn", prenom: "THỊ", date_de_naissance: new Date("2008-03-02T00:00:00.000Z") },
      });
      const decaEffectif = await insertDecaEffectif({
        nom: "NGUYỄN",
        prenom: "Thị",
        date_de_naissance: new Date("2008-03-02T00:00:00.000Z"),
      });
      await missionLocaleEffectifsDb().insertOne(
        testDoc<IMissionLocaleEffectif>(
          createMlEffectifDoc(testDoc<IEffectif>(decaEffectif), {
            identifiant_normalise: { nom: "NGUYỄN", prenom: "Thị", date_de_naissance: new Date("2008-03-02") },
            soft_deleted: false,
          })
        )
      );

      const result = await getCfaEffectifDetail(organismeId, erpEffectif._id.toString());

      expect(result.effectif).toMatchObject({ id: decaEffectif._id });
    });

    it("préfère le dossier ML d'un jumeau ERP à celui d'un jumeau DECA plus récent", async () => {
      const apprenant = { nom: "MARTIN", prenom: "Lou", date_de_naissance: new Date("2008-05-04T00:00:00.000Z") };
      const identifiant_normalise = { nom: "MARTIN", prenom: "Lou", date_de_naissance: new Date("2008-05-04") };
      const sansDossier = await insertEffectif({ apprenant });
      const jumeauErp = await insertEffectif({ apprenant });
      const jumeauDeca = await insertDecaEffectif(apprenant);
      await missionLocaleEffectifsDb().insertMany([
        testDoc<IMissionLocaleEffectif>(
          createMlEffectifDoc(testDoc<IEffectif>(jumeauDeca), {
            identifiant_normalise,
            soft_deleted: false,
            updated_at: new Date("2026-01-01"),
          })
        ),
        testDoc<IMissionLocaleEffectif>(
          createMlEffectifDoc(jumeauErp, {
            identifiant_normalise,
            soft_deleted: false,
            updated_at: new Date("2025-01-01"),
          })
        ),
      ]);

      const result = await getCfaEffectifDetail(organismeId, sansDossier._id.toString());

      expect(result.effectif).toMatchObject({ id: jumeauErp._id });
    });
  });

  describe("declareCfaEffectifRupture", () => {
    it("throw 404 si effectif non trouvé", async () => {
      await expect(
        declareCfaEffectifRupture(organismeId, new ObjectId().toString(), "effectifs", new Date(), userId)
      ).rejects.toThrow("Effectif non trouvé");
    });

    it("met à jour un missionLocaleEffectif existant", async () => {
      const effectif = await insertEffectif();
      await missionLocaleEffectifsDb().insertOne(testDoc<IMissionLocaleEffectif>(createMlEffectifDoc(effectif)));

      const dateRupture = new Date("2026-01-15");
      const result = await declareCfaEffectifRupture(
        organismeId,
        effectif._id.toString(),
        "effectifs",
        dateRupture,
        userId
      );

      expect(result).toEqual({ created: false, updated: true });

      const updated = await missionLocaleEffectifsDb().findOne({ effectif_id: effectif._id });
      expect(updated?.cfa_rupture_declaration?.date_rupture).toEqual(dateRupture);
    });

    it("crée un nouveau missionLocaleEffectif", async () => {
      const mlNumericId = 42;
      const effectif = await insertEffectif({
        apprenant: {
          nom: "TEST",
          prenom: "User",
          adresse: { mission_locale_id: mlNumericId },
        },
      });

      await organisationsDb().insertOne(
        testDoc<IOrganisation>({
          _id: mlOrganisationId,
          type: "MISSION_LOCALE",
          ml_id: mlNumericId,
          nom: "ML Test",
          created_at: new Date(),
        })
      );

      await organisationsDb().insertOne(testDoc<IOrganisation>(organisation));

      const dateRupture = new Date("2026-01-15");
      const result = await declareCfaEffectifRupture(
        organismeId,
        effectif._id.toString(),
        "effectifs",
        dateRupture,
        userId
      );

      expect(result).toEqual({ created: true, updated: false });

      const created = await missionLocaleEffectifsDb().findOne({ effectif_id: effectif._id });
      expect(created).toBeTruthy();
      expect(created?.cfa_rupture_declaration?.date_rupture).toEqual(dateRupture);
      expect(created?.mission_locale_id).toEqual(mlOrganisationId);
    });

    it("throw badData si pas de mission_locale_id", async () => {
      const effectif = await insertEffectif({
        apprenant: {
          nom: "TEST",
          prenom: "User",
          adresse: {},
        },
      });

      await expect(
        declareCfaEffectifRupture(organismeId, effectif._id.toString(), "effectifs", new Date(), userId)
      ).rejects.toThrow("zone Mission Locale non identifiée");
    });

    it("migre un ml record orphelin lié à un effectif jumeau (DECA → ERP)", async () => {
      const ddn = new Date("2005-06-15T00:00:00Z");
      const apprenantBase = {
        nom: "TESTNOM_C",
        prenom: "Prenomc",
        date_de_naissance: ddn,
        adresse: { mission_locale_id: 337 },
      };

      const decaEffectif = {
        _id: new ObjectId(),
        deca_raw_id: new ObjectId(),
        ...(await createSampleEffectif({
          organisme: sampleOrganisme,
          annee_scolaire: ANNEE_SCOLAIRE,
          apprenant: apprenantBase,
          source: SOURCE_APPRENANT.DECA,
        })),
        organisme_id: organismeId,
        is_deca_compatible: true,
      };
      await effectifsDECADb().insertOne(testDoc<IEffectifDECA>(decaEffectif));

      const mlRecord = createMlEffectifDoc(decaEffectif, {
        identifiant_normalise: { nom: "TESTNOM_C", prenom: "Prenomc", date_de_naissance: ddn },
        soft_deleted: false,
      });
      await missionLocaleEffectifsDb().insertOne(testDoc<IMissionLocaleEffectif>(mlRecord));

      await organisationsDb().insertOne(
        testDoc<IOrganisation>({
          _id: mlOrganisationId,
          type: "MISSION_LOCALE",
          ml_id: 337,
          nom: "ML Test",
          created_at: new Date(),
        })
      );
      await organisationsDb().insertOne(testDoc<IOrganisation>(organisation));

      const erpEffectif = await insertEffectif({ apprenant: apprenantBase });

      const dateRupture = new Date("2026-01-10");
      const result = await declareCfaEffectifRupture(
        organismeId,
        erpEffectif._id.toString(),
        "effectifs",
        dateRupture,
        userId
      );

      expect(result).toEqual({ created: false, updated: true });

      const migrated = await missionLocaleEffectifsDb().findOne({ _id: mlRecord._id });
      expect(migrated?.effectif_id).toEqual(erpEffectif._id);
      expect(migrated?.effectif_snapshot?._id).toEqual(erpEffectif._id);
      expect(migrated?.cfa_rupture_declaration?.date_rupture).toEqual(dateRupture);

      const detail = await getCfaEffectifDetail(organismeId, erpEffectif._id.toString());
      expect(detail.effectif).toMatchObject({ cfa_rupture_declaration: { date_rupture: dateRupture } });
    });

    it("squatter ERP soft-deleted bloquant la migration : ressuscite + applique la rupture", async () => {
      const ddn = new Date("2005-06-15T00:00:00Z");
      const apprenantBase = {
        nom: "TESTNOM_D",
        prenom: "Prenomd",
        date_de_naissance: ddn,
        adresse: { mission_locale_id: 337 },
      };

      const decaEffectif = {
        _id: new ObjectId(),
        deca_raw_id: new ObjectId(),
        ...(await createSampleEffectif({
          organisme: sampleOrganisme,
          annee_scolaire: ANNEE_SCOLAIRE,
          apprenant: apprenantBase,
          source: SOURCE_APPRENANT.DECA,
        })),
        organisme_id: organismeId,
        is_deca_compatible: true,
      };
      await effectifsDECADb().insertOne(testDoc<IEffectifDECA>(decaEffectif));

      // Orphan DECA actif avec identifiant_normalise.
      const orphanMlRecord = createMlEffectifDoc(decaEffectif, {
        identifiant_normalise: { nom: "TESTNOM_D", prenom: "Prenomd", date_de_naissance: ddn },
        soft_deleted: false,
      });
      await missionLocaleEffectifsDb().insertOne(testDoc<IMissionLocaleEffectif>(orphanMlRecord));

      await organisationsDb().insertOne(
        testDoc<IOrganisation>({
          _id: mlOrganisationId,
          type: "MISSION_LOCALE",
          ml_id: 337,
          nom: "ML Test",
          created_at: new Date(),
        })
      );
      await organisationsDb().insertOne(testDoc<IOrganisation>(organisation));

      const erpEffectif = await insertEffectif({ apprenant: apprenantBase });

      // Squatter ERP soft-deleted occupant déjà (ml, erpEffectif._id).
      const squatterMlRecord = createMlEffectifDoc(erpEffectif, {
        soft_deleted: true,
        situation: SITUATION_ENUM.RDV_PRIS,
      });
      await missionLocaleEffectifsDb().insertOne(testDoc<IMissionLocaleEffectif>(squatterMlRecord));

      const dateRupture = new Date("2026-01-10");
      const result = await declareCfaEffectifRupture(
        organismeId,
        erpEffectif._id.toString(),
        "effectifs",
        dateRupture,
        userId
      );

      expect(result).toEqual({ created: false, updated: true });

      // Squatter ressuscité, rupture appliquée.
      const squatterAfter = await missionLocaleEffectifsDb().findOne({ _id: squatterMlRecord._id });
      expect(squatterAfter?.soft_deleted).toBe(false);
      expect(squatterAfter?.effectif_id).toEqual(erpEffectif._id);
      expect(squatterAfter?.cfa_rupture_declaration?.date_rupture).toEqual(dateRupture);
      expect(squatterAfter?.organisme_data?.rupture).toBe(true);
      // Situation préexistante du squatter conservée.
      expect(squatterAfter?.situation).toBe("RDV_PRIS");

      // Orphan soft-deleted.
      const orphanAfter = await missionLocaleEffectifsDb().findOne({ _id: orphanMlRecord._id });
      expect(orphanAfter?.soft_deleted).toBe(true);
    });

    it("migre un ml record bound à un autre effectif du MÊME CFA (re-ingest multi-année)", async () => {
      // Apprenant ré-ingéré : plusieurs effectifs sur le même CFA, record ML lié à
      // l'ancien. Sans migration, le toggle resterait OFF au refresh.
      const ddn = new Date("2005-06-15T00:00:00Z");
      const apprenantBase = {
        nom: "TESTNOM_E",
        prenom: "Prenome",
        date_de_naissance: ddn,
        adresse: { mission_locale_id: 337 },
      };

      // Effectif "ancien" (année précédente) auquel le record ML est lié.
      const oldEffectif = await insertEffectif({ apprenant: apprenantBase });

      const oldMlRecord = createMlEffectifDoc(oldEffectif, {
        identifiant_normalise: { nom: "TESTNOM_E", prenom: "Prenome", date_de_naissance: ddn },
        soft_deleted: false,
      });
      await missionLocaleEffectifsDb().insertOne(testDoc<IMissionLocaleEffectif>(oldMlRecord));

      await organisationsDb().insertOne(
        testDoc<IOrganisation>({
          _id: mlOrganisationId,
          type: "MISSION_LOCALE",
          ml_id: 337,
          nom: "ML Test",
          created_at: new Date(),
        })
      );
      await organisationsDb().insertOne(testDoc<IOrganisation>(organisation));

      // Effectif "courant" — celui sur lequel le user déclare la rupture.
      const newEffectif = await insertEffectif({ apprenant: apprenantBase });

      const dateRupture = new Date("2026-02-10");
      const result = await declareCfaEffectifRupture(
        organismeId,
        newEffectif._id.toString(),
        "effectifs",
        dateRupture,
        userId
      );

      expect(result).toEqual({ created: false, updated: true });

      // Le record ML a bien été repointé vers le nouvel effectif.
      const migrated = await missionLocaleEffectifsDb().findOne({ _id: oldMlRecord._id });
      expect(migrated?.effectif_id).toEqual(newEffectif._id);
      expect(migrated?.effectif_snapshot?._id).toEqual(newEffectif._id);
      expect(migrated?.cfa_rupture_declaration?.date_rupture).toEqual(dateRupture);
      expect(migrated?.organisme_data?.rupture).toBe(true);

      // Le pipeline UI joint sur effectif_id — on vérifie la même clé.
      const lookup = await missionLocaleEffectifsDb().findOne({
        effectif_id: newEffectif._id,
        soft_deleted: { $ne: true },
      });
      expect(lookup?.cfa_rupture_declaration?.date_rupture).toEqual(dateRupture);

      // Pas de duplicat actif.
      const allActive = await missionLocaleEffectifsDb()
        .find({
          "identifiant_normalise.nom": "TESTNOM_E",
          mission_locale_id: mlOrganisationId,
          soft_deleted: { $ne: true },
        })
        .toArray();
      expect(allActive).toHaveLength(1);
    });

    it("migre un ml record orphelin lié à un autre CFA (cross-organisme, même ML cible)", async () => {
      // Même apprenant remonté par deux établissements (ex. deux sites d'une CMA).
      // Record orphelin sur l'autre CFA, même ML cible — sans migration, E11000 puis
      // patch du squatter sans repointer effectif_id.
      const ddn = new Date("2005-06-15T00:00:00Z");
      const apprenantBase = {
        nom: "TESTNOM_F",
        prenom: "Prenomf",
        date_de_naissance: ddn,
        adresse: { mission_locale_id: 337 },
      };

      const otherOrganismeId = new ObjectId(id(11));
      const otherOrganisme = {
        _id: otherOrganismeId,
        ...createRandomOrganisme(),
      };
      await organismesDb().insertOne(otherOrganisme);

      const otherEffectifId = new ObjectId();
      const otherEffectif = {
        _id: otherEffectifId,
        ...(await createSampleEffectif({
          organisme: otherOrganisme,
          annee_scolaire: ANNEE_SCOLAIRE,
          apprenant: apprenantBase,
        })),
        organisme_id: otherOrganismeId,
      };
      await effectifsDb().insertOne(testDoc<IEffectif>(otherEffectif));

      const orphanMlRecord = createMlEffectifDoc(otherEffectif, {
        effectif_snapshot: { ...otherEffectif, organisme_id: otherOrganismeId },
        identifiant_normalise: { nom: "TESTNOM_F", prenom: "Prenomf", date_de_naissance: ddn },
        soft_deleted: false,
        computed: { organisme: { ml_beta_activated_at: new Date("2026-01-05"), is_allowed_collab: true } },
      });
      await missionLocaleEffectifsDb().insertOne(testDoc<IMissionLocaleEffectif>(orphanMlRecord));

      await organisationsDb().insertOne(
        testDoc<IOrganisation>({
          _id: mlOrganisationId,
          type: "MISSION_LOCALE",
          ml_id: 337,
          nom: "ML Test",
          created_at: new Date(),
        })
      );
      await organisationsDb().insertOne(testDoc<IOrganisation>(organisation));

      const erpEffectif = await insertEffectif({ apprenant: apprenantBase });

      const dateRupture = new Date("2026-02-10");
      const result = await declareCfaEffectifRupture(
        organismeId,
        erpEffectif._id.toString(),
        "effectifs",
        dateRupture,
        userId
      );

      expect(result).toEqual({ created: false, updated: true });

      const migrated = await missionLocaleEffectifsDb().findOne({ _id: orphanMlRecord._id });
      expect(migrated?.effectif_id).toEqual(erpEffectif._id);
      expect(migrated?.effectif_snapshot?.organisme_id).toEqual(organismeId);
      expect(migrated?.cfa_rupture_declaration?.date_rupture).toEqual(dateRupture);
      expect(migrated?.organisme_data?.rupture).toBe(true);
      expect(migrated?.computed?.organisme).toEqual({ ml_beta_activated_at: null, is_allowed_collab: false });

      const allActive = await missionLocaleEffectifsDb()
        .find({
          "identifiant_normalise.nom": "TESTNOM_F",
          mission_locale_id: mlOrganisationId,
          soft_deleted: { $ne: true },
        })
        .toArray();
      expect(allActive).toHaveLength(1);
    });

    it("cross-ML : repointe effectif_id et snapshot, préserve ML d'origine et historique", async () => {
      // Apprenant a un record sur ML A, l'effectif Arras a ML B. L'index unique global
      // sur (identifiant_normalise) bloque l'INSERT — on repointe seulement effectif_id
      // et snapshot vers le CFA appelant (toggle UI), en préservant la ML d'origine et
      // l'historique de traitement (la ML qui suit reste celle qui a déjà commencé).
      const ddn = new Date("2005-06-15T00:00:00Z");
      const apprenantBase = {
        nom: "TESTNOM_A",
        prenom: "Prenoma",
        date_de_naissance: ddn,
        adresse: { mission_locale_id: 337 },
      };

      const otherMlId = new ObjectId(id(12));
      const otherOrganismeId = new ObjectId(id(13));
      const otherOrganisme = {
        _id: otherOrganismeId,
        ...createRandomOrganisme(),
      };
      await organismesDb().insertOne(otherOrganisme);

      const otherEffectifId = new ObjectId();
      const otherEffectif = {
        _id: otherEffectifId,
        ...(await createSampleEffectif({
          organisme: otherOrganisme,
          annee_scolaire: ANNEE_SCOLAIRE,
          apprenant: { ...apprenantBase, adresse: { mission_locale_id: 999 } },
        })),
        organisme_id: otherOrganismeId,
      };
      await effectifsDb().insertOne(testDoc<IEffectif>(otherEffectif));

      const existingMlRecord = createMlEffectifDoc(otherEffectif, {
        mission_locale_id: otherMlId,
        effectif_snapshot: { ...otherEffectif, organisme_id: otherOrganismeId },
        identifiant_normalise: { nom: "TESTNOM_A", prenom: "Prenoma", date_de_naissance: ddn },
        soft_deleted: false,
        situation: SITUATION_ENUM.INJOIGNABLE_APRES_RELANCES,
        commentaires: "déjà appelé par l'ancienne ML",
        current_status: { value: "RUPTURANT", date: new Date("2025-11-20") },
        computed: { organisme: { ml_beta_activated_at: new Date("2026-01-05"), is_allowed_collab: true } },
      });
      await missionLocaleEffectifsDb().insertOne(testDoc<IMissionLocaleEffectif>(existingMlRecord));

      await organisationsDb().insertOne(
        testDoc<IOrganisation>({
          _id: mlOrganisationId,
          type: "MISSION_LOCALE",
          ml_id: 337,
          nom: "ML Test (cible)",
          created_at: new Date(),
        })
      );
      await organisationsDb().insertOne(testDoc<IOrganisation>(organisation));

      const erpEffectif = await insertEffectif({ apprenant: apprenantBase });

      const dateRupture = new Date("2026-02-10");
      const result = await declareCfaEffectifRupture(
        organismeId,
        erpEffectif._id.toString(),
        "effectifs",
        dateRupture,
        userId
      );

      expect(result).toEqual({ created: false, updated: true });

      const migrated = await missionLocaleEffectifsDb().findOne({ _id: existingMlRecord._id });

      // Repointé vers le CFA appelant : toggle UI fonctionne.
      expect(migrated?.effectif_id).toEqual(erpEffectif._id);
      expect(migrated?.effectif_snapshot?._id).toEqual(erpEffectif._id);
      expect(migrated?.effectif_snapshot?.organisme_id).toEqual(organismeId);
      expect(migrated?.cfa_rupture_declaration?.date_rupture).toEqual(dateRupture);
      expect(migrated?.organisme_data?.rupture).toBe(true);
      expect(migrated?.computed?.organisme).toEqual({ ml_beta_activated_at: null, is_allowed_collab: false });

      // ML d'origine préservée : continuité du suivi côté ML qui a déjà traité.
      expect(migrated?.mission_locale_id).toEqual(otherMlId);
      expect(migrated?.situation).toBe("INJOIGNABLE_APRES_RELANCES");
      expect(migrated?.commentaires).toBe("déjà appelé par l'ancienne ML");
      expect(migrated?.current_status?.value).toBe("RUPTURANT");

      // Pas de duplicat actif.
      const allActive = await missionLocaleEffectifsDb()
        .find({
          "identifiant_normalise.nom": "TESTNOM_A",
          soft_deleted: { $ne: true },
        })
        .toArray();
      expect(allActive).toHaveLength(1);
    });

    it("ne migre PAS un orphelin ERP cross-organisme vers un effectif DECA (priorité ERP > DECA)", async () => {
      // Orphelin cross-org bound à un ERP. CFA déclare la rupture via DECA pour le
      // même apprenant — patch en place sans repointer effectif_id (priorité ERP).
      const ddn = new Date("2005-06-15T00:00:00Z");
      const apprenantBase = {
        nom: "TESTNOM_G",
        prenom: "Prenomg",
        date_de_naissance: ddn,
        adresse: { mission_locale_id: 337 },
      };

      const otherOrganismeId = new ObjectId(id(14));
      const otherOrganisme = {
        _id: otherOrganismeId,
        ...createRandomOrganisme(),
      };
      await organismesDb().insertOne(otherOrganisme);

      const otherErpEffectifId = new ObjectId();
      const otherErpEffectif = {
        _id: otherErpEffectifId,
        ...(await createSampleEffectif({
          organisme: otherOrganisme,
          annee_scolaire: ANNEE_SCOLAIRE,
          apprenant: apprenantBase,
        })),
        organisme_id: otherOrganismeId,
      };
      await effectifsDb().insertOne(testDoc<IEffectif>(otherErpEffectif));

      const orphanMlRecord = createMlEffectifDoc(otherErpEffectif, {
        effectif_snapshot: { ...otherErpEffectif, organisme_id: otherOrganismeId },
        identifiant_normalise: { nom: "TESTNOM_G", prenom: "Prenomg", date_de_naissance: ddn },
        soft_deleted: false,
      });
      await missionLocaleEffectifsDb().insertOne(testDoc<IMissionLocaleEffectif>(orphanMlRecord));

      const decaEffectif = {
        _id: new ObjectId(),
        deca_raw_id: new ObjectId(),
        ...(await createSampleEffectif({
          organisme: sampleOrganisme,
          annee_scolaire: ANNEE_SCOLAIRE,
          apprenant: apprenantBase,
          source: SOURCE_APPRENANT.DECA,
        })),
        organisme_id: organismeId,
      };
      await effectifsDECADb().insertOne(testDoc<IEffectifDECA>(decaEffectif));

      await organisationsDb().insertOne(
        testDoc<IOrganisation>({
          _id: mlOrganisationId,
          type: "MISSION_LOCALE",
          ml_id: 337,
          nom: "ML Test",
          created_at: new Date(),
        })
      );
      await organisationsDb().insertOne(testDoc<IOrganisation>(organisation));

      const dateRupture = new Date("2026-02-10");
      const result = await declareCfaEffectifRupture(
        organismeId,
        decaEffectif._id.toString(),
        "effectifsDECA",
        dateRupture,
        userId
      );

      expect(result).toEqual({ created: false, updated: true });

      const after = await missionLocaleEffectifsDb().findOne({ _id: orphanMlRecord._id });
      expect(after?.effectif_id).toEqual(otherErpEffectifId);
      expect(after?.effectif_snapshot?.organisme_id).toEqual(otherOrganismeId);
      expect(after?.cfa_rupture_declaration?.date_rupture).toEqual(dateRupture);
      expect(after?.organisme_data?.rupture).toBe(true);
    });

    it("ne migre PAS dans le sens ERP → DECA quand un ml record est déjà bound à un ERP", async () => {
      const ddn = new Date("2005-06-15T00:00:00Z");
      const apprenantBase = {
        nom: "TESTNOM_H",
        prenom: "Prenomh",
        date_de_naissance: ddn,
        adresse: { mission_locale_id: 337 },
      };

      const erpEffectif = await insertEffectif({ apprenant: apprenantBase });
      const mlRecord = createMlEffectifDoc(erpEffectif, {
        identifiant_normalise: { nom: "TESTNOM_H", prenom: "Prenomh", date_de_naissance: ddn },
        soft_deleted: false,
      });
      await missionLocaleEffectifsDb().insertOne(testDoc<IMissionLocaleEffectif>(mlRecord));

      const decaEffectif = {
        _id: new ObjectId(),
        deca_raw_id: new ObjectId(),
        ...(await createSampleEffectif({
          organisme: sampleOrganisme,
          annee_scolaire: ANNEE_SCOLAIRE,
          apprenant: apprenantBase,
          source: SOURCE_APPRENANT.DECA,
        })),
        organisme_id: organismeId,
      };
      await effectifsDECADb().insertOne(testDoc<IEffectifDECA>(decaEffectif));

      await organisationsDb().insertOne(
        testDoc<IOrganisation>({
          _id: mlOrganisationId,
          type: "MISSION_LOCALE",
          ml_id: 337,
          nom: "ML Test",
          created_at: new Date(),
        })
      );
      await organisationsDb().insertOne(testDoc<IOrganisation>(organisation));

      const dateRupture = new Date("2026-01-10");
      const result = await declareCfaEffectifRupture(
        organismeId,
        decaEffectif._id.toString(),
        "effectifsDECA",
        dateRupture,
        userId
      );

      expect(result).toEqual({ created: false, updated: true });

      const after = await missionLocaleEffectifsDb().findOne({ _id: mlRecord._id });
      expect(after?.effectif_id).toEqual(erpEffectif._id);
      expect(after?.effectif_snapshot?._id).toEqual(erpEffectif._id);
      expect(after?.cfa_rupture_declaration?.date_rupture).toEqual(dateRupture);
    });

    it("cross-ML : ne migre PAS dans le sens ERP → DECA (priorité ERP > DECA, patch en place)", async () => {
      const ddn = new Date("2005-06-15T00:00:00Z");
      const apprenantBase = {
        nom: "TESTNOM_I",
        prenom: "Prenomi",
        date_de_naissance: ddn,
        adresse: { mission_locale_id: 337 },
      };

      const otherMlId = new ObjectId(id(15));
      const otherOrganismeId = new ObjectId(id(16));
      const otherOrganisme = {
        _id: otherOrganismeId,
        ...createRandomOrganisme(),
      };
      await organismesDb().insertOne(otherOrganisme);

      const otherErpEffectifId = new ObjectId();
      const otherErpEffectif = {
        _id: otherErpEffectifId,
        ...(await createSampleEffectif({
          organisme: otherOrganisme,
          annee_scolaire: ANNEE_SCOLAIRE,
          apprenant: { ...apprenantBase, adresse: { mission_locale_id: 999 } },
        })),
        organisme_id: otherOrganismeId,
      };
      await effectifsDb().insertOne(testDoc<IEffectif>(otherErpEffectif));

      const existingMlRecord = createMlEffectifDoc(otherErpEffectif, {
        mission_locale_id: otherMlId,
        effectif_snapshot: { ...otherErpEffectif, organisme_id: otherOrganismeId },
        identifiant_normalise: { nom: "TESTNOM_I", prenom: "Prenomi", date_de_naissance: ddn },
        soft_deleted: false,
        situation: SITUATION_ENUM.INJOIGNABLE_APRES_RELANCES,
      });
      await missionLocaleEffectifsDb().insertOne(testDoc<IMissionLocaleEffectif>(existingMlRecord));

      const decaEffectif = {
        _id: new ObjectId(),
        deca_raw_id: new ObjectId(),
        ...(await createSampleEffectif({
          organisme: sampleOrganisme,
          annee_scolaire: ANNEE_SCOLAIRE,
          apprenant: apprenantBase,
          source: SOURCE_APPRENANT.DECA,
        })),
        organisme_id: organismeId,
      };
      await effectifsDECADb().insertOne(testDoc<IEffectifDECA>(decaEffectif));

      await organisationsDb().insertOne(
        testDoc<IOrganisation>({
          _id: mlOrganisationId,
          type: "MISSION_LOCALE",
          ml_id: 337,
          nom: "ML Test",
          created_at: new Date(),
        })
      );
      await organisationsDb().insertOne(testDoc<IOrganisation>(organisation));

      const dateRupture = new Date("2026-02-10");
      const result = await declareCfaEffectifRupture(
        organismeId,
        decaEffectif._id.toString(),
        "effectifsDECA",
        dateRupture,
        userId
      );

      expect(result).toEqual({ created: false, updated: true });

      const after = await missionLocaleEffectifsDb().findOne({ _id: existingMlRecord._id });
      expect(after?.effectif_id).toEqual(otherErpEffectifId);
      expect(after?.effectif_snapshot?.organisme_id).toEqual(otherOrganismeId);
      expect(after?.cfa_rupture_declaration?.date_rupture).toEqual(dateRupture);
      expect(after?.organisme_data?.rupture).toBe(true);
      expect(after?.mission_locale_id).toEqual(otherMlId);
      expect(after?.situation).toBe("INJOIGNABLE_APRES_RELANCES");
    });
  });
});
