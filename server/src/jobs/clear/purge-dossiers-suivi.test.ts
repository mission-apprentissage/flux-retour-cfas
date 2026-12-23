import { ObjectId } from "mongodb";
import type { IFranceTravailEffectif } from "shared/models/data/franceTravailEffectif.model";
import { type IMissionLocaleEffectif, SITUATION_ENUM } from "shared/models/data/missionLocaleEffectif.model";
import { describe, expect, it } from "vitest";

import {
  franceTravailEffectifsDb,
  missionLocaleEffectifsDb,
  missionLocaleEffectifsLogDb,
} from "@/common/model/collections";
import { useMongo } from "@tests/jest/setupMongo";

import { purgerDossiersSuivi } from "./purge-dossiers-suivi";

useMongo();

const maintenant = new Date("2026-11-18T00:00:00Z");
const date = (iso: string) => new Date(`${iso}T00:00:00Z`);

const dossierMl = (extra: Record<string, unknown> = {}) => ({
  _id: new ObjectId(),
  mission_locale_id: new ObjectId(),
  effectif_id: new ObjectId(),
  created_at: date("2024-01-10"),
  situation: "RDV_PRIS",
  current_status: { value: "ABANDON", date: date("2024-07-05") },
  effectif_snapshot: { annee_scolaire: "2023-2024", apprenant: { nom: "DUPONT" } },
  ...extra,
});

const dossierFt = (created_at: string) => ({
  _id: new ObjectId(),
  effectif_id: new ObjectId(),
  created_at: date(created_at),
  current_status: { value: "INSCRIT", date: date(created_at) },
  effectif_snapshot: { annee_scolaire: "2023-2024", apprenant: { nom: "DUPONT" } },
  ft_data: {},
});

const insererMl = async (dossiers: ReturnType<typeof dossierMl>[]) => {
  await missionLocaleEffectifsDb().insertMany(dossiers as unknown as IMissionLocaleEffectif[], {
    bypassDocumentValidation: true,
  });
};

const insererFt = async (dossiers: ReturnType<typeof dossierFt>[]) => {
  await franceTravailEffectifsDb().insertMany(dossiers as unknown as IFranceTravailEffectif[], {
    bypassDocumentValidation: true,
  });
};

const log = (mission_locale_effectif_id: ObjectId) => ({
  _id: new ObjectId(),
  mission_locale_effectif_id,
  situation: SITUATION_ENUM.RDV_PRIS,
  created_at: date("2024-02-01"),
  read_by: [],
});

const idsMl = async () =>
  (
    await missionLocaleEffectifsDb()
      .find({}, { projection: { _id: 1 } })
      .toArray()
  )
    .map(({ _id }) => _id.toString())
    .sort();

const ids = (dossiers: Array<{ _id: ObjectId }>) => dossiers.map(({ _id }) => _id.toString()).sort();

describe("purgerDossiersSuivi()", () => {
  it("supprime un dossier ML rompu depuis plus de deux ans avec ses logs", async () => {
    const ancien = dossierMl({ date_rupture: date("2024-11-17") });
    const recent = dossierMl({ date_rupture: date("2024-11-19") });
    await insererMl([ancien, recent]);
    await missionLocaleEffectifsLogDb().insertMany([log(ancien._id), log(recent._id)]);

    const resultat = await purgerDossiersSuivi({ maintenant });

    expect(resultat.missionLocale).toStrictEqual({
      supprimes: 1,
      gardesAnneeActive: 0,
      gardesSuiviRecent: 0,
      liesSupprimes: 1,
      parAnnee: { "2023-2024": { inconnue: 1 } },
      comptes: 1,
    });
    expect(await idsMl()).toStrictEqual([recent._id.toString()]);
    expect(
      (await missionLocaleEffectifsLogDb().find({}).toArray()).map((doc) => doc.mission_locale_effectif_id)
    ).toStrictEqual([recent._id]);
  });

  it("se replie sur la rupture déclarée par le CFA, puis sur la création", async () => {
    const declarationAncienne = dossierMl({ cfa_rupture_declaration: { date_rupture: date("2024-06-01") } });
    const declarationRecente = dossierMl({ cfa_rupture_declaration: { date_rupture: date("2025-03-01") } });
    const creationAncienne = dossierMl();
    const creationRecente = dossierMl({ created_at: date("2025-02-01") });
    const ruptureRecente = dossierMl({ date_rupture: date("2025-01-15") });
    await insererMl([declarationAncienne, declarationRecente, creationAncienne, creationRecente, ruptureRecente]);

    const resultat = await purgerDossiersSuivi({ maintenant });

    expect(resultat.missionLocale.supprimes).toBe(2);
    expect(await idsMl()).toStrictEqual(ids([declarationRecente, creationRecente, ruptureRecente]));
  });

  it("part de la rupture la plus récente, déclarée par le CFA ou en cours", async () => {
    const ruptureEnCours = dossierMl({
      date_rupture: date("2024-10-14"),
      current_status: { value: "RUPTURANT", date: date("2025-07-01") },
    });
    const declarationPlusRecente = dossierMl({
      date_rupture: date("2024-09-21"),
      cfa_rupture_declaration: { date_rupture: date("2026-03-31") },
    });
    const statutRecentSansRupture = dossierMl({
      date_rupture: date("2024-09-21"),
      current_status: { value: "APPRENTI", date: date("2025-09-01") },
    });
    const ruptureEnCoursAncienne = dossierMl({ current_status: { value: "RUPTURANT", date: date("2024-03-01") } });
    await insererMl([ruptureEnCours, declarationPlusRecente, statutRecentSansRupture, ruptureEnCoursAncienne]);

    const resultat = await purgerDossiersSuivi({ maintenant });

    expect(resultat.missionLocale.supprimes).toBe(2);
    expect(await idsMl()).toStrictEqual(ids([ruptureEnCours, declarationPlusRecente]));
  });

  it("garde un dossier dont le conseiller s'est occupé depuis moins de deux ans", async () => {
    const suiviRecent = dossierMl({
      date_rupture: date("2024-09-21"),
      current_status: { value: "APPRENTI", date: date("2026-09-01") },
      situation: "RDV_PRIS",
      date_derniere_action_ml: date("2026-10-01"),
    });
    const suiviAncien = dossierMl({ date_rupture: date("2024-09-21"), date_derniere_action_ml: date("2024-10-01") });
    await insererMl([suiviRecent, suiviAncien]);

    const resultat = await purgerDossiersSuivi({ maintenant });

    expect(resultat.missionLocale.supprimes).toBe(1);
    expect(await idsMl()).toStrictEqual(ids([suiviRecent]));
  });

  it("garde un dossier traité, à recontacter, en attente de rendez-vous ou de rappel, ou au journal récent", async () => {
    const rupture = { date_rupture: date("2024-09-21") };
    const traite = dossierMl({ ...rupture, date_traitement: date("2026-10-01") });
    const aRecontacter = dossierMl({ ...rupture, date_dernier_passage_a_recontacter: date("2026-10-01") });
    const rdvSouhaite = dossierMl({ ...rupture, souhaite_rdv_at: date("2026-10-01") });
    const rappelDemande = dossierMl({ ...rupture, whatsapp_callback_requested_at: date("2026-10-01") });
    const journalRecent = dossierMl(rupture);
    const journalVide = dossierMl(rupture);
    const ancien = dossierMl(rupture);
    await insererMl([traite, aRecontacter, rdvSouhaite, rappelDemande, journalRecent, journalVide, ancien]);
    await missionLocaleEffectifsLogDb().insertMany([
      { ...log(journalRecent._id), created_at: date("2026-10-01") },
      { _id: new ObjectId(), mission_locale_effectif_id: journalVide._id, created_at: date("2026-10-01"), read_by: [] },
    ]);

    const resultat = await purgerDossiersSuivi({ maintenant });

    expect(resultat.missionLocale).toMatchObject({ supprimes: 2, gardesSuiviRecent: 1 });
    expect(await idsMl()).toStrictEqual(ids([traite, aRecontacter, rdvSouhaite, rappelDemande, journalRecent]));
  });

  it("supprime aussi les dossiers masqués rompus depuis plus de deux ans", async () => {
    await insererMl([dossierMl({ soft_deleted: true, date_rupture: date("2024-01-05") })]);

    await purgerDossiersSuivi({ maintenant });

    expect(await idsMl()).toStrictEqual([]);
  });

  it("garde un dossier d'une année scolaire active malgré une date ancienne", async () => {
    const actif = dossierMl({
      date_rupture: date("2024-01-05"),
      effectif_snapshot: { annee_scolaire: "2025-2026", apprenant: { nom: "DUPONT" } },
    });
    await insererMl([actif]);

    const resultat = await purgerDossiersSuivi({ maintenant });

    expect(resultat.missionLocale).toStrictEqual({
      supprimes: 0,
      gardesAnneeActive: 1,
      gardesSuiviRecent: 0,
      liesSupprimes: 0,
      parAnnee: {},
      comptes: 0,
    });
    expect(await idsMl()).toStrictEqual([actif._id.toString()]);
  });

  it("supprime les dossiers France Travail créés depuis plus de deux ans", async () => {
    const ancien = dossierFt("2024-11-17");
    const recent = dossierFt("2024-11-19");
    await insererFt([ancien, recent]);

    const resultat = await purgerDossiersSuivi({ maintenant });

    expect(resultat.franceTravail).toStrictEqual({
      supprimes: 1,
      gardesAnneeActive: 0,
      gardesSuiviRecent: 0,
      liesSupprimes: 0,
      parAnnee: { "2023-2024": { inconnue: 1 } },
    });
    expect(ids(await franceTravailEffectifsDb().find({}).toArray())).toStrictEqual([recent._id.toString()]);
  });

  it("passe d'abord sur les dossiers masqués sans trace", async () => {
    const masque = dossierMl({ soft_deleted: true, situation: null, created_at: date("2025-05-28") });
    await insererMl([masque]);

    const resultat = await purgerDossiersSuivi({ maintenant });

    expect(resultat.dossiersMasques.supprimes).toBe(1);
    expect(await idsMl()).toStrictEqual([]);
  });

  it("n'écrit rien en simulation et ne compte pas deux fois un dossier masqué", async () => {
    const ancien = dossierMl({ date_rupture: date("2024-01-05") });
    const masqueAncien = dossierMl({ soft_deleted: true, situation: null, date_rupture: date("2024-01-05") });
    await insererMl([ancien, masqueAncien]);
    await missionLocaleEffectifsLogDb().insertOne(log(ancien._id));
    await insererFt([dossierFt("2024-01-10")]);

    const resultat = await purgerDossiersSuivi({ maintenant, dryRun: true });

    expect(resultat.dossiersMasques.supprimes).toBe(1);
    expect(resultat.missionLocale).toStrictEqual({
      supprimes: 1,
      gardesAnneeActive: 0,
      gardesSuiviRecent: 0,
      liesSupprimes: 1,
      parAnnee: { "2023-2024": { inconnue: 1 } },
      comptes: 1,
    });
    expect(resultat.franceTravail.supprimes).toBe(1);
    expect(await idsMl()).toStrictEqual(ids([ancien, masqueAncien]));
    expect(await missionLocaleEffectifsLogDb().countDocuments()).toBe(1);
    expect(await franceTravailEffectifsDb().countDocuments()).toBe(1);
  });

  it("supprime les logs restés sans dossier après un lot interrompu", async () => {
    const vivant = dossierMl({ date_rupture: date("2025-06-01") });
    await insererMl([vivant]);
    await missionLocaleEffectifsLogDb().insertMany([log(vivant._id), log(new ObjectId()), log(new ObjectId())]);

    expect((await purgerDossiersSuivi({ maintenant, dryRun: true })).logsOrphelinsSupprimes).toBe(2);
    expect(await missionLocaleEffectifsLogDb().countDocuments()).toBe(3);

    expect((await purgerDossiersSuivi({ maintenant })).logsOrphelinsSupprimes).toBe(2);
    expect(
      await missionLocaleEffectifsLogDb()
        .find({}, { projection: { _id: 0, mission_locale_effectif_id: 1 } })
        .toArray()
    ).toStrictEqual([{ mission_locale_effectif_id: vivant._id }]);
  });
});
