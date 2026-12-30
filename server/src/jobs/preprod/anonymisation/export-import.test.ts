import { PassThrough, Readable } from "node:stream";

import { BSON, ObjectId, type Document } from "mongodb";
import { afterEach, describe, expect, it } from "vitest";

import { getDatabase, getMongodbClient } from "@/common/mongodb";
import { useMongo } from "@tests/jest/setupMongo";
import {
  CLE_INCONNUE,
  GenerateurDeSentinelles,
  SECRET_DE_TEST,
  verifierSortie,
} from "@tests/utils/sentinellesAnonymisation";

import { exporterAnonymise } from "./export";
import { MARQUEUR_FLUX, VERSION_FLUX } from "./flux";
import { FluxRefuse, importerAnonymise } from "./import";
import { REGISTRE } from "./registre";

const anonymisees = Object.keys(REGISTRE).filter((nom) => REGISTRE[nom].mode === "anonymiser");
const SANS_VALIDATION = { bypassDocumentValidation: true };

const source = () => getDatabase();
const cible = () => getMongodbClient().db(`${getDatabase().databaseName}-import`);

async function exporterVersTampon(secret = SECRET_DE_TEST): Promise<Buffer> {
  const flux = new PassThrough();
  const morceaux: Buffer[] = [];
  flux.on("data", (morceau: Buffer) => morceaux.push(morceau));
  try {
    await exporterAnonymise({ db: source(), sortie: flux, secret });
  } finally {
    flux.end();
  }
  return Buffer.concat(morceaux);
}

async function transferer() {
  const flux = new PassThrough();
  const exporte = exporterAnonymise({ db: source(), sortie: flux, secret: SECRET_DE_TEST }).finally(() => flux.end());
  const importe = importerAnonymise({ db: cible(), entree: flux, env: "test" });
  const [rapportExport, rapportImport] = await Promise.all([exporte, importe]);
  return { rapportExport, rapportImport };
}

describe("export puis import anonymisés", () => {
  useMongo();

  afterEach(async () => {
    await cible().dropDatabase();
  });

  it("transfère les collections du registre sans donnée personnelle, avec leurs index, et retire le reste", async () => {
    const generateur = new GenerateurDeSentinelles();
    const originaux = new Map<string, Document[]>();
    for (const collection of anonymisees) {
      const documents = generateur
        .documentsDe(collection)
        .map((document) => (collection === "effectifsQueue" ? { ...document, created_at: new Date() } : document));
      originaux.set(collection, documents);
      await source().collection(collection).insertMany(documents, SANS_VALIDATION);
    }
    await source()
      .collection("effectifsQueue")
      .insertOne({ _id: new ObjectId(), created_at: new Date("2020-01-01") }, SANS_VALIDATION);
    const region = { _id: new ObjectId(), code: "99", nom: "zqregioncopiee" };
    await source().collection("regions").insertOne(region, SANS_VALIDATION);
    await source().collection("jwtSessions").insertOne({ jwt: "zqjetonsession" }, SANS_VALIDATION);
    await source().collection("ancienneCollection").insertOne({ nom: "zqhorsregistre" });
    await source().collection("organismes").createIndex({ siret: 1 }, { name: "siret_test" });
    await cible().collection("restePreprod").insertOne({ nom: "zqrestepreprod" });
    await cible().collection("effectifs").insertOne({ nom: "zqancienpreprod" });

    const { rapportExport, rapportImport } = await transferer();

    expect(rapportExport.horsRegistre).toContain("ancienneCollection");
    expect(rapportImport.supprimees).toEqual(["restePreprod"]);
    const presentes = (await cible().listCollections({}, { nameOnly: true }).toArray()).map(({ name }) => name);
    expect(presentes.sort()).toEqual(Object.keys(REGISTRE).sort());
    for (const collection of anonymisees) {
      const recus = await cible().collection(collection).find().toArray();
      const attendus = originaux.get(collection) ?? [];
      expect(recus).toHaveLength(attendus.length);
      for (const original of attendus) {
        const recu = recus.find(({ _id }) => _id.equals(original._id as ObjectId));
        const { fuites, gardeesPerdues } = verifierSortie(collection, generateur.sentinellesDe(original), recu);

        expect(JSON.stringify(recu)).not.toContain(CLE_INCONNUE);
        expect(fuites).toEqual([]);
        expect(gardeesPerdues).toEqual([]);
      }
    }
    expect(await cible().collection("regions").find().toArray()).toEqual([region]);
    expect(await cible().collection("jwtSessions").countDocuments()).toBe(0);
    const index = await cible().collection("organismes").listIndexes().toArray();
    expect(index.map(({ name }) => name)).toContain("siret_test");
    expect(rapportImport.collections).toEqual(rapportExport.collections);
  });

  it("garde distincts les identifiants DECA d'une personne saisie avec deux casses", async () => {
    const [modele] = new GenerateurDeSentinelles().documentsDe("effectifsDECA");
    const commun = {
      source: "DECA",
      organisme_id: new ObjectId(),
      annee_scolaire: "2025-2026",
    };
    const saisie = (nom: string, id_erp_apprenant: string) => ({
      ...modele,
      ...commun,
      _id: new ObjectId(),
      id_erp_apprenant,
      apprenant: {
        ...(modele.apprenant as Document),
        nom,
        prenom: "Zqprenom",
        date_de_naissance: new Date("2007-03-01T00:00:00.000Z"),
        nationalite: 1,
      },
    });
    await source()
      .collection("effectifsDECA")
      .insertMany([saisie("LeBlanc", "a1b2c3d4e5f60718"), saisie("Leblanc", "0918f7e6d5c4b3a2")], SANS_VALIDATION);
    await source()
      .collection("effectifsDECA")
      .createIndex({ organisme_id: 1, annee_scolaire: 1, id_erp_apprenant: 1 }, { unique: true });

    await transferer();

    const identifiants = await cible().collection("effectifsDECA").distinct("id_erp_apprenant");
    expect(identifiants).toHaveLength(2);
    expect(identifiants).not.toContain("a1b2c3d4e5f60718");
    expect(identifiants).not.toContain("0918f7e6d5c4b3a2");
  });

  it("refuse un flux vide, sans marqueur ou hors preprod sans rien supprimer", async () => {
    await cible().collection("effectifs").insertOne({ nom: "zqancienpreprod" });
    const sansMarqueur = BSON.serialize({ t: "flux", marqueur: "dump-brut", version: VERSION_FLUX });
    const valide = BSON.serialize({ t: "flux", marqueur: MARQUEUR_FLUX, version: VERSION_FLUX });

    await expect(importerAnonymise({ db: cible(), entree: Readable.from([]), env: "test" })).rejects.toThrow(
      FluxRefuse
    );
    await expect(
      importerAnonymise({ db: cible(), entree: Readable.from([sansMarqueur]), env: "test" })
    ).rejects.toThrow(FluxRefuse);
    await expect(
      importerAnonymise({ db: cible(), entree: Readable.from([Buffer.from("pas du bson")]), env: "test" })
    ).rejects.toThrow(FluxRefuse);
    await expect(
      importerAnonymise({ db: cible(), entree: Readable.from([valide]), env: "production" })
    ).rejects.toThrow(FluxRefuse);
    expect(await cible().collection("effectifs").countDocuments()).toBe(1);
  });

  it("échoue sur un flux tronqué sans le prendre pour un refus", async () => {
    const flux = await exporterVersTampon();

    const essai = importerAnonymise({
      db: cible(),
      entree: Readable.from([flux.subarray(0, flux.length - 3)]),
      env: "test",
    });

    await expect(essai).rejects.toThrow(Error);
    await expect(essai).rejects.not.toThrow(FluxRefuse);
  });

  it("n'écrit rien sans clé d'anonymisation", async () => {
    const flux = new PassThrough();
    const morceaux: Buffer[] = [];
    flux.on("data", (morceau: Buffer) => morceaux.push(morceau));

    await expect(exporterAnonymise({ db: source(), sortie: flux, secret: "" })).rejects.toThrow(
      "La clé d'anonymisation"
    );
    expect(morceaux).toEqual([]);
  });
});
