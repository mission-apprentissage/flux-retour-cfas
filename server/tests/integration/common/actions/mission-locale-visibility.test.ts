import { ObjectId } from "mongodb";
import { STATUT_APPRENANT } from "shared/constants";
import { IOrganisationMissionLocale } from "shared/models";
import type { IMissionLocaleEffectif } from "shared/models";
import type { IEffectif } from "shared/models/data/effectifs.model";
import { API_EFFECTIF_LISTE, CFA_SITUATION_TYPE_ENUM } from "shared/models/data/missionLocaleEffectif.model";
import type { IOrganisation } from "shared/models/data/organisations.model";
import { getAnneesScolaireListFromDate } from "shared/utils";
import { describe, it, beforeEach, expect } from "vitest";

import {
  getAllEffectifForMissionLocaleCursor,
  getEffectifARisqueByMissionLocaleId,
  getEffectifFromMissionLocaleId,
  getEffectifsParMoisByMissionLocaleId,
} from "@/common/actions/mission-locale/mission-locale.actions";
import { effectifsDb, missionLocaleEffectifsDb, organisationsDb, organismesDb } from "@/common/model/collections";
import { createSampleEffectif, createRandomOrganisme } from "@tests/data/randomizedSample";
import { useMongo } from "@tests/jest/setupMongo";
import { id, testDoc } from "@tests/utils/testUtils";

const ANNEE_SCOLAIRE = getAnneesScolaireListFromDate(new Date())[0];
const organismeId = new ObjectId(id(1));
const mlOrganisationId = new ObjectId(id(2));

const sampleOrganisme = {
  _id: organismeId,
  ...createRandomOrganisme({ siret: "19040492100016" }),
};

const missionLocale = {
  _id: mlOrganisationId,
  type: "MISSION_LOCALE",
  ml_id: 42,
  nom: "ML Test",
  created_at: new Date(),
} as IOrganisationMissionLocale;

const monthsAgo = (months: number) => {
  const date = new Date();
  date.setUTCMonth(date.getUTCMonth() - months, 15);
  date.setUTCHours(0, 0, 0, 0);
  return date;
};

const monthKeyOf = (date: Date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)).toISOString();

const flatten = (result: Awaited<ReturnType<typeof getEffectifsParMoisByMissionLocaleId>>) =>
  result.flatMap(({ data }) => data);

async function insertMlRecord(
  overrides: Record<string, unknown> = {},
  apprenantOverrides: Record<string, unknown> = {}
) {
  const snapshot = await createSampleEffectif({
    organisme: sampleOrganisme,
    annee_scolaire: ANNEE_SCOLAIRE,
    apprenant: {
      nom: "VISIBILITE",
      prenom: "Test",
      date_de_naissance: new Date(new Date().getFullYear() - 20, 0, 1),
      ...apprenantOverrides,
    },
  });

  const doc = {
    _id: new ObjectId(),
    mission_locale_id: mlOrganisationId,
    effectif_id: new ObjectId(),
    effectif_snapshot: {
      ...snapshot,
      _id: new ObjectId(),
      organisme_id: organismeId,
      _computed: {
        ...snapshot._computed,
        statut: { ...snapshot._computed?.statut, en_cours: STATUT_APPRENANT.INSCRIT },
      },
    },
    effectif_snapshot_date: new Date(),
    created_at: new Date(),
    date_rupture: null,
    current_status: { value: STATUT_APPRENANT.INSCRIT, date: new Date() },
    ...overrides,
  };
  await missionLocaleEffectifsDb().insertOne(testDoc<IMissionLocaleEffectif>(doc));
  return doc;
}

const collabDossier = (reponseAt: Date, extra: Record<string, unknown> = {}) => ({
  organisme_data: { acc_conjoint: true, reponse_at: reponseAt },
  ...extra,
});

describe("Visibilité mission locale des dossiers sans date de rupture", () => {
  useMongo();

  beforeEach(async () => {
    await missionLocaleEffectifsDb().deleteMany({});
    await organisationsDb().deleteMany({});
    await organismesDb().deleteMany({});
    await organismesDb().insertOne(sampleOrganisme);
    await organisationsDb().insertOne(testDoc<IOrganisation>(missionLocale));
  });

  it("rend visible un dossier de collaboration sans date de rupture dans la liste à traiter", async () => {
    await insertMlRecord(collabDossier(monthsAgo(1)));

    const result = await getEffectifsParMoisByMissionLocaleId(missionLocale, { type: API_EFFECTIF_LISTE.A_TRAITER });

    expect(flatten(result)).toHaveLength(1);
  });

  it("le rattache au mois de son envoi", async () => {
    const reponseAt = monthsAgo(2);
    await insertMlRecord(collabDossier(reponseAt));

    const result = await getEffectifsParMoisByMissionLocaleId(missionLocale, { type: API_EFFECTIF_LISTE.A_TRAITER });

    const bucket = result.find(({ month }) => month === monthKeyOf(reponseAt));
    expect(bucket?.data).toHaveLength(1);
  });

  it("le rend visible dans la liste prioritaire", async () => {
    await insertMlRecord(collabDossier(monthsAgo(1)));

    const result = await getEffectifARisqueByMissionLocaleId(missionLocale, API_EFFECTIF_LISTE.PRIORITAIRE);

    expect(result.effectifs).toHaveLength(1);
    expect(result.effectifs[0].acc_conjoint).toBe(true);
  });

  it("masque un dossier de collaboration au-delà de 26 ans", async () => {
    await insertMlRecord(collabDossier(monthsAgo(1)), {
      date_de_naissance: new Date(new Date().getFullYear() - 27, 0, 1),
    });

    const result = await getEffectifsParMoisByMissionLocaleId(missionLocale, { type: API_EFFECTIF_LISTE.A_TRAITER });

    expect(flatten(result)).toHaveLength(0);
  });

  it("masque un dossier RQTH au-delà de 26 ans", async () => {
    await insertMlRecord(
      { date_rupture: monthsAgo(1), current_status: { value: STATUT_APPRENANT.RUPTURANT, date: monthsAgo(1) } },
      { date_de_naissance: new Date(new Date().getFullYear() - 27, 0, 1), rqth: true }
    );

    const result = await getEffectifsParMoisByMissionLocaleId(missionLocale, { type: API_EFFECTIF_LISTE.A_TRAITER });

    expect(flatten(result)).toHaveLength(0);
  });

  it("refuse l'ouverture de la fiche d'un jeune de plus de 26 ans", async () => {
    const doc = await insertMlRecord(
      { date_rupture: monthsAgo(1), current_status: { value: STATUT_APPRENANT.RUPTURANT, date: monthsAgo(1) } },
      { date_de_naissance: new Date(new Date().getFullYear() - 27, 0, 1), rqth: true }
    );

    await expect(
      getEffectifFromMissionLocaleId(missionLocale, doc.effectif_snapshot._id.toString(), API_EFFECTIF_LISTE.A_TRAITER)
    ).rejects.toMatchObject({ output: { statusCode: 404 } });
  });

  it("laisse hors de la liste un dossier de plus de 26 ans sans collaboration", async () => {
    await insertMlRecord(
      { date_rupture: monthsAgo(1), current_status: { value: STATUT_APPRENANT.RUPTURANT, date: monthsAgo(1) } },
      { date_de_naissance: new Date(new Date().getFullYear() - 27, 0, 1) }
    );

    const result = await getEffectifsParMoisByMissionLocaleId(missionLocale, { type: API_EFFECTIF_LISTE.A_TRAITER });

    expect(flatten(result)).toHaveLength(0);
  });

  it("laisse hors de la liste un dossier sans rupture ni collaboration", async () => {
    await insertMlRecord();

    const result = await getEffectifsParMoisByMissionLocaleId(missionLocale, { type: API_EFFECTIF_LISTE.A_TRAITER });

    expect(flatten(result)).toHaveLength(0);
  });

  it("ne présente pas un dossier de prévention comme un nouveau contrat", async () => {
    const doc = await insertMlRecord({
      ...collabDossier(monthsAgo(1)),
      current_status: { value: STATUT_APPRENANT.APPRENTI, date: monthsAgo(6) },
    });
    await missionLocaleEffectifsDb().updateOne(
      { _id: doc._id },
      { $set: { "organisme_data.situation_type": CFA_SITUATION_TYPE_ENUM.EN_CONTRAT } }
    );

    const { effectif } = await getEffectifFromMissionLocaleId(
      missionLocale,
      doc.effectif_snapshot._id.toString(),
      API_EFFECTIF_LISTE.A_TRAITER
    );

    expect(effectif.nouveau_contrat).toBe(false);
  });

  it("n'élargit pas le curseur d'hydratation sur la collection effectifs", async () => {
    await effectifsDb().deleteMany({});
    const effectif = await createSampleEffectif({
      organisme: sampleOrganisme,
      annee_scolaire: ANNEE_SCOLAIRE,
      apprenant: {
        nom: "CURSEUR",
        prenom: "Test",
        date_de_naissance: new Date(new Date().getFullYear() - 20, 0, 1),
        adresse: { mission_locale_id: 42 },
      },
    });
    await effectifsDb().insertOne(testDoc<IEffectif>({ ...effectif, _id: new ObjectId(), organisme_id: organismeId }));

    const cursor = getAllEffectifForMissionLocaleCursor(42);

    expect(await cursor.toArray()).toHaveLength(0);
  });
});

describe("Envoi automatique à 45 jours d'un jeune reparti en contrat", () => {
  useMongo();

  const daysAgo = (days: number) => {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() - days);
    date.setUTCHours(0, 0, 0, 0);
    return date;
  };

  beforeEach(async () => {
    await missionLocaleEffectifsDb().deleteMany({});
    await organisationsDb().deleteMany({});
    await organismesDb().deleteMany({});
    await organismesDb().insertOne(sampleOrganisme);
    await organisationsDb().insertOne(testDoc<IOrganisation>(missionLocale));
  });

  const enContratDepuis = (debutContrat: Date, extra: Record<string, unknown> = {}) => ({
    date_rupture: daysAgo(90),
    current_status: { value: STATUT_APPRENANT.APPRENTI, date: debutContrat },
    computed: { organisme: { is_allowed_collab: true } },
    ...extra,
  });

  const aTraiter = async () =>
    flatten(await getEffectifsParMoisByMissionLocaleId(missionLocale, { type: API_EFFECTIF_LISTE.A_TRAITER }));

  it("n'envoie pas automatiquement un jeune reparti en contrat avant le 45e jour", async () => {
    await insertMlRecord(enContratDepuis(daysAgo(70)));

    expect(await aTraiter()).toHaveLength(0);
  });

  it("envoie un jeune reparti en contrat après le 45e jour", async () => {
    await insertMlRecord(enContratDepuis(daysAgo(30)));

    expect(await aTraiter()).toHaveLength(1);
  });

  it("garde visible un dossier sur lequel la ML a déjà écrit", async () => {
    await insertMlRecord(enContratDepuis(daysAgo(70), { commentaires: "Appel prévu" }));

    expect(await aTraiter()).toHaveLength(1);
  });

  it("garde visible un dossier sur lequel la ML a agi sans situation ni commentaire", async () => {
    await insertMlRecord(enContratDepuis(daysAgo(70), { date_derniere_action_ml: daysAgo(60) }));

    expect(await aTraiter()).toHaveLength(1);
  });

  it("transmet toujours la demande de collaboration du CFA", async () => {
    await insertMlRecord(enContratDepuis(daysAgo(70), collabDossier(daysAgo(80))));

    expect(await aTraiter()).toHaveLength(1);
  });

  it("n'envoie pas à la suspension de la collaboration un jeune reparti en contrat avant", async () => {
    const suspendu = (debutContrat: Date) =>
      insertMlRecord({
        date_rupture: daysAgo(20),
        current_status: { value: STATUT_APPRENANT.APPRENTI, date: debutContrat },
        computed: { organisme: { is_allowed_collab: true, collab_suspended_at: daysAgo(5) } },
      });

    const avant = await suspendu(daysAgo(10));
    expect(await aTraiter()).toHaveLength(0);

    await missionLocaleEffectifsDb().deleteOne({ _id: avant._id });
    await suspendu(daysAgo(2));
    expect(await aTraiter()).toHaveLength(1);
  });
});
