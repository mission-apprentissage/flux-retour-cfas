import { Collection, ObjectId } from "mongodb";
import { STATUT_APPRENANT } from "shared/constants";
import type { IEffectif } from "shared/models/data/effectifs.model";
import { describe, expect, it, vi } from "vitest";

import { createFranceTravailEffectifSnapshot } from "@/common/actions/franceTravail/franceTravailEffectif.actions";
import { franceTravailEffectifsDb } from "@/common/model/collections";
import { dedupeInscritSansContrat } from "@/jobs/hydrate/france-travail/hydrate-france-travail";
import { useMongo } from "@tests/jest/setupMongo";

useMongo();

const identite = { nom: "DUPONT", prenom: "Jean", date_de_naissance: new Date("2000-01-15T00:00:00Z") };

const effectifInscrit = (apprenant: Partial<IEffectif["apprenant"]> = {}) =>
  ({
    _id: new ObjectId(),
    organisme_id: new ObjectId(),
    annee_scolaire: "2026-2027",
    source: "ERP",
    id_erp_apprenant: new ObjectId().toString(),
    apprenant: {
      nom: "dupont ",
      prenom: "jean",
      date_de_naissance: new Date("2000-01-14T23:00:00Z"),
      historique_statut: [],
      adresse: { region: "11" },
      ...apprenant,
    },
    _computed: {
      statut: {
        en_cours: STATUT_APPRENANT.INSCRIT,
        parcours: [{ date: new Date("2026-09-01T00:00:00Z"), valeur: STATUT_APPRENANT.INSCRIT }],
      },
    },
  }) as unknown as IEffectif;

const masques = async () =>
  (
    await franceTravailEffectifsDb()
      .find({ soft_deleted: true }, { projection: { _id: 1 } })
      .toArray()
  ).map(({ _id }) => _id.toString());

describe("dédoublonnage des dossiers France Travail sur l'identité", () => {
  it("pose l'identité normalisée et masque le dossier plus ancien de la même personne", async () => {
    const ancien = effectifInscrit();
    const recent = effectifInscrit({ nom: "DUPONT", prenom: "Jean", date_de_naissance: identite.date_de_naissance });
    const autrePersonne = effectifInscrit({ nom: "MARTIN" });

    await createFranceTravailEffectifSnapshot(ancien);
    await createFranceTravailEffectifSnapshot(autrePersonne);
    await createFranceTravailEffectifSnapshot(recent);

    expect((await franceTravailEffectifsDb().findOne({ _id: recent._id }))?.identifiant_normalise).toStrictEqual(
      identite
    );
    expect(await franceTravailEffectifsDb().findOne({ _id: recent._id })).not.toHaveProperty("person_id");
    expect(await masques()).toStrictEqual([ancien._id.toString()]);
  });

  it("garde un seul dossier quand deux dossiers de la même personne sont traités en même temps", async () => {
    const premier = { ...effectifInscrit(), transmitted_at: new Date("2026-09-02T00:00:00Z") };
    const second = { ...effectifInscrit(), transmitted_at: new Date("2026-10-02T00:00:00Z") };

    await Promise.all([createFranceTravailEffectifSnapshot(premier), createFranceTravailEffectifSnapshot(second)]);

    expect(await masques()).toStrictEqual([premier._id.toString()]);
  });

  it("garde le dossier le plus récent quand un autre arrive entre la lecture et le masquage", async () => {
    const transmis = (jour: number) => ({ ...effectifInscrit(), transmitted_at: new Date(Date.UTC(2026, 8, jour)) });
    const existant = transmis(1);
    const enCours = transmis(2);
    const dernier = transmis(3);
    await createFranceTravailEffectifSnapshot(existant);
    const updateMany = Collection.prototype.updateMany;
    const espion = vi.spyOn(Collection.prototype, "updateMany").mockImplementationOnce(async function (
      this: Collection,
      ...args: Parameters<Collection["updateMany"]>
    ) {
      await createFranceTravailEffectifSnapshot(dernier);
      return updateMany.apply(this, args);
    });

    await createFranceTravailEffectifSnapshot(enCours);
    espion.mockRestore();

    expect((await masques()).sort()).toStrictEqual([existant._id.toString(), enCours._id.toString()].sort());
  });

  it("ne rapproche pas deux homonymes nés un jour différent", async () => {
    const premier = effectifInscrit();
    const homonyme = effectifInscrit({ date_de_naissance: new Date("2001-03-20T00:00:00Z") });

    await createFranceTravailEffectifSnapshot(premier);
    await createFranceTravailEffectifSnapshot(homonyme);

    expect(await masques()).toStrictEqual([]);
  });

  it("garde le dossier le plus récemment transmis pour chaque personne", async () => {
    const ancien = { ...effectifInscrit(), transmitted_at: new Date("2026-09-02T00:00:00Z") };
    const recent = { ...effectifInscrit(), transmitted_at: new Date("2026-10-02T00:00:00Z") };
    const seul = { ...effectifInscrit({ nom: "MARTIN" }), transmitted_at: new Date("2026-09-02T00:00:00Z") };
    for (const effectif of [recent, ancien, seul]) {
      await createFranceTravailEffectifSnapshot(effectif, false);
    }
    expect(await masques()).toStrictEqual([]);

    await dedupeInscritSansContrat();

    expect(await masques()).toStrictEqual([ancien._id.toString()]);
  });
});
