import { ObjectId } from "mongodb";
import type { IEffectif } from "shared/models";
import type { IEffectifDECA } from "shared/models/data/effectifsDECA.model";
import { COLONNES_AFFELNET_CONSERVEES, type IVoeuAffelnet } from "shared/models/data/voeuxAffelnet.model";
import { beforeEach, describe, expect, it } from "vitest";

import {
  findDeletedVoeux,
  getAffelnetVoeuxNonConcretise,
  updateVoeuxAffelnetEffectif,
  updateVoeuxAffelnetEffectifDeca,
} from "@/common/actions/affelnet.actions";
import { voeuxAffelnetDb } from "@/common/model/collections";
import { useMongo } from "@tests/jest/setupMongo";

useMongo();

const IMPORT = new Date("2026-06-15T10:00:00.000Z");
const AVANT = new Date("2026-06-01T10:00:00.000Z");
const PREMIERE_SUPPRESSION = new Date("2026-05-01T10:00:00.000Z");

const ids = { absent: new ObjectId(), dejaSupprime: new ObjectId(), importe: new ObjectId() };

const voeu = (_id: ObjectId) => voeuxAffelnetDb().findOne({ _id });

const nouveauVoeu = (_id: ObjectId, updated_at: Date): IVoeuAffelnet => ({
  _id,
  created_at: AVANT,
  updated_at,
  is_contacted: false,
  annee_scolaire_rentree: "2026",
  raw: { ine: _id.toString(), nom: "DUPONT", prenom_1: "Jean" },
  _computed: { formation: {}, organisme: {} },
});

describe("findDeletedVoeux", () => {
  const campagnePrecedente = new ObjectId();

  beforeEach(async () => {
    await voeuxAffelnetDb().insertMany([
      nouveauVoeu(ids.absent, AVANT),
      { ...nouveauVoeu(ids.dejaSupprime, AVANT), deleted_at: PREMIERE_SUPPRESSION },
      nouveauVoeu(ids.importe, IMPORT),
      { ...nouveauVoeu(campagnePrecedente, AVANT), annee_scolaire_rentree: "2025" },
    ]);
  });

  it("marque supprimés les seuls vœux absents de l'import qui ne l'étaient pas déjà", async () => {
    expect(await findDeletedVoeux(IMPORT, "2026")).toBe(1);

    expect((await voeu(ids.absent))?.deleted_at).toBeInstanceOf(Date);
    expect((await voeu(ids.dejaSupprime))?.deleted_at).toEqual(PREMIERE_SUPPRESSION);
    expect(await voeu(ids.importe)).not.toHaveProperty("deleted_at");
  });

  it("laisse les vœux des campagnes précédentes", async () => {
    await findDeletedVoeux(IMPORT, "2026");

    expect(await voeu(campagnePrecedente)).not.toHaveProperty("deleted_at");
  });

  it("ne change plus rien au second passage", async () => {
    await findDeletedVoeux(IMPORT, "2026");
    const premier = (await voeu(ids.absent))?.deleted_at;

    expect(await findDeletedVoeux(IMPORT, "2026")).toBe(0);
    expect((await voeu(ids.absent))?.deleted_at).toEqual(premier);
  });
});

describe("updateVoeuxAffelnetEffectifDeca", () => {
  const formateurId = new ObjectId();
  const effectifDecaId = new ObjectId();
  const contrat = {
    apprenant: { nom: "DUPONT", prenom: "JEAN" },
    annee_scolaire: "2026-2027",
  } as unknown as IEffectifDECA;

  const voeuChez = (_id: ObjectId, organisme_formateur_id: ObjectId): IVoeuAffelnet => ({
    ...nouveauVoeu(_id, AVANT),
    organisme_formateur_id,
    raw: { ine: _id.toString(), nom: "Dupont", prenom_1: "Jean", uai_etatblissement_formateur: "0802004U" },
  });

  it("relie le contrat DECA au vœu du même jeune chez son organisme formateur", async () => {
    const chezFormateur = new ObjectId();
    const ailleurs = new ObjectId();
    await voeuxAffelnetDb().insertMany([voeuChez(chezFormateur, formateurId), voeuChez(ailleurs, new ObjectId())]);

    await updateVoeuxAffelnetEffectifDeca(effectifDecaId, { ...contrat, organisme_formateur_id: formateurId });

    expect((await voeu(chezFormateur))?.effectif_deca_id).toEqual(effectifDecaId);
    expect(await voeu(ailleurs)).not.toHaveProperty("effectif_deca_id");
  });

  it("ne relie rien sans organisme formateur", async () => {
    const _id = new ObjectId();
    await voeuxAffelnetDb().insertOne({
      ...nouveauVoeu(_id, AVANT),
      raw: { ine: "x", nom: "Dupont", prenom_1: "Jean" },
    });

    await updateVoeuxAffelnetEffectifDeca(effectifDecaId, { ...contrat, organisme_formateur_id: null });

    expect(await voeu(_id)).not.toHaveProperty("effectif_deca_id");
  });
});

describe("updateVoeuxAffelnetEffectif", () => {
  it("relie l'effectif ERP au vœu quand le nom contient des caractères spéciaux de regex", async () => {
    const effectifId = new ObjectId();
    const _id = new ObjectId();
    const autre = new ObjectId();
    await voeuxAffelnetDb().insertMany([
      {
        ...nouveauVoeu(_id, AVANT),
        raw: { ine: "a", nom: "D'ARC (DE)", prenom_1: "Jean+", uai_etatblissement_formateur: "0802004U" },
      },
      {
        ...nouveauVoeu(autre, AVANT),
        raw: { ine: "b", nom: "D'ARC DE", prenom_1: "Jeannn", uai_etatblissement_formateur: "0802004U" },
      },
    ]);
    const effectif = {
      apprenant: { nom: "d'arc (de)", prenom: "JEAN+" },
      annee_scolaire: "2026-2027",
    } as unknown as IEffectif;

    await updateVoeuxAffelnetEffectif(effectifId, effectif, "0802004U");

    expect((await voeu(_id))?.effectif_id).toEqual(effectifId);
    expect(await voeu(autre)).not.toHaveProperty("effectif_id");
  });
});

describe("getAffelnetVoeuxNonConcretise", () => {
  it("exporte toutes ses colonnes depuis les colonnes conservées", async () => {
    const raw = Object.fromEntries(COLONNES_AFFELNET_CONSERVEES.map((colonne) => [colonne, `v-${colonne}`]));
    await voeuxAffelnetDb().insertOne({ ...nouveauVoeu(new ObjectId(), IMPORT), raw });

    const [ligne] = await getAffelnetVoeuxNonConcretise(null, "2026");

    expect(ligne).toMatchObject({
      ine: "v-ine",
      nom: "v-nom",
      prenom_1: "v-prenom_1",
      prenom_2: "v-prenom_2",
      prenom_3: "v-prenom_3",
      adresse_1: "v-adresse_1",
      adresse_2: "v-adresse_2",
      adresse_3: "v-adresse_3",
      adresse_4: "v-adresse_4",
      code_postal: "v-code_postal",
      ville: "v-ville",
      pays: "v-pays",
      mail_responsable_1: "v-mail_responsable_1",
      mail_responsable_2: "v-mail_responsable_2",
      telephone_responsable_1: "v-telephone_responsable_1",
      telephone_responsable_2: "v-telephone_responsable_2",
      ville_etab_origine: "v-ville_etab_origine",
      type_etab_origine: "v-type_etab_origine",
      libelle_etab_origine: "v-libelle_etab_origine",
      uai_etablissement_formateur: "v-uai_etatblissement_formateur",
      uai_etablissement_responsable: "v-uai_etablissement_responsable",
      uai_cio_etablissement_accueil: "v-uai_cio_etab_accueil",
      type_etablissement_accueil: "v-type_etab_accueil",
      libelle_pulic_etablissement_accueil: "v-libelle_public_etablissement",
    });
  });

  it("se replie sur le libellé court quand le libellé public est vide", async () => {
    const raw = {
      ...Object.fromEntries(COLONNES_AFFELNET_CONSERVEES.map((colonne) => [colonne, `v-${colonne}`])),
      libelle_public_etablissement: "",
    };
    await voeuxAffelnetDb().insertOne({ ...nouveauVoeu(new ObjectId(), IMPORT), raw });

    const [ligne] = await getAffelnetVoeuxNonConcretise(null, "2026");

    expect(ligne).toMatchObject({ libelle_pulic_etablissement_accueil: "v-libelle_etab_accueil" });
  });
});
