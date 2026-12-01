import { createHash } from "node:crypto";

import { Collection, ObjectId, OptionalUnlessRequiredId, WithoutId } from "mongodb";
import { SOURCE_APPRENANT } from "shared/constants";
import { IEffectif } from "shared/models/data/effectifs.model";
import { IEffectifDECA } from "shared/models/data/effectifsDECA.model";
import { IOrganisme } from "shared/models/data/organismes.model";

import { withComputedFields } from "@/common/actions/effectifs.actions";
import { sipaDeptToDb } from "@/common/actions/sipa-vnext.actions";
import parentLogger from "@/common/logger";
import { organismesDb, sipaVnextEffectifsDb, sipaVnextEffectifsDECADb } from "@/common/model/collections";
import { FORMATIONS_CLICHY } from "@/jobs/seed-recette/catalogue/clichy-jeunes";
import { NOMS, PRENOMS, email, identite } from "@/jobs/seed-recette/identites";

const logger = parentLogger.child({ module: "job:sipa:vnext:seed-volume" });

const MARQUEUR = "SIPA_VNEXT_VOLUME";
const VISIBLES_MAX = 4000;
const JOURS_PAR_DEPARTEMENT = 3;
const TAILLE_LOT = 1000;
const JOUR_MS = 24 * 3600 * 1000;

const pgcd = (a: number, b: number): number => (b === 0 ? a : pgcd(b, a % b));
const COUPLES_NOM_PRENOM = (PRENOMS.length * NOMS.length) / pgcd(PRENOMS.length, NOMS.length);

const FORMATIONS = [
  FORMATIONS_CLICHY.CUISINE,
  FORMATIONS_CLICHY.BAC_PRO_MCV,
  FORMATIONS_CLICHY.MCO,
  FORMATIONS_CLICHY.COIFFURE,
  FORMATIONS_CLICHY.BOULANGER,
  FORMATIONS_CLICHY.SIO_SLAM,
];

type Source = "ERP" | "DECA";
type Profil = "INSCRIT" | "CONTRAT_ERP" | "CONTRAT_DECA" | "DOUBLON" | "RUPTURE";

const PROFILS_VISIBLES: Profil[] = ["INSCRIT", "CONTRAT_ERP", "CONTRAT_DECA", "DOUBLON"];

const SOURCES: Record<Profil, Source[]> = {
  INSCRIT: ["ERP"],
  CONTRAT_ERP: ["ERP"],
  CONTRAT_DECA: ["DECA"],
  DOUBLON: ["ERP", "DECA"],
  RUPTURE: ["DECA"],
};

const jour = (annee: number, mois: number, quantieme: number) => new Date(Date.UTC(annee, mois - 1, quantieme));

const idDeterministe = (graine: string) => new ObjectId(createHash("sha1").update(graine).digest("hex").slice(0, 24));

function rangDepartement(departement: string): number {
  if (departement === "2A") return 20;
  if (departement === "2B") return 96;
  const code = Number(departement);
  return code < 100 ? code : code - 874;
}

interface Contexte {
  rentree: number;
  departementSipa: string;
  rang: number;
  organismes: IOrganisme[];
  now: Date;
}

function eleve(i: number, profil: Profil, { rentree, rang, organismes }: Contexte) {
  const { nom, prenom, sexe } = identite(i);
  const formation = FORMATIONS[i % FORMATIONS.length];
  const entree = jour(rentree, 9, 1 + (i % 28));
  return {
    profil,
    organisme: organismes[i % organismes.length],
    formation,
    entree,
    fin: jour(rentree + Math.ceil(formation.dureeMois / 12), 6, 30),
    apprenant: {
      nom,
      prenom,
      sexe,
      date_de_naissance: jour(
        rentree - 16,
        1,
        1 + (rang - 1) * JOURS_PAR_DEPARTEMENT + Math.floor(i / COUPLES_NOM_PRENOM)
      ),
      ine:
        i % 5 === 0
          ? null
          : `${String(rang).padStart(3, "0")}${String(rentree % 100).padStart(2, "0")}${String(i).padStart(5, "0")}V`,
      courriel: email(prenom, nom),
      telephone: "0600000000",
      has_nir: false,
      historique_statut: [],
    },
  };
}

async function documentDe(e: ReturnType<typeof eleve>, source: Source, marqueur: string, ctx: Contexte) {
  const contrats =
    e.profil === "INSCRIT"
      ? []
      : [
          {
            date_debut: e.entree,
            date_fin: e.fin,
            date_rupture: e.profil === "RUPTURE" ? new Date(e.entree.getTime() + 14 * JOUR_MS) : null,
          },
        ];
  const base = {
    organisme_id: e.organisme._id,
    organisme_responsable_id: e.organisme._id,
    organisme_formateur_id: e.organisme._id,
    id_erp_apprenant: marqueur,
    source_organisme_id: MARQUEUR,
    annee_scolaire: `${ctx.rentree}-${ctx.rentree + 1}`,
    apprenant: e.apprenant,
    formation: {
      cfd: e.formation.cfd,
      rncp: e.formation.rncp,
      libelle_long: e.formation.libelle_long,
      libelle_court: e.formation.libelle_court,
      niveau: e.formation.niveau,
      niveau_libelle: e.formation.niveau_libelle,
      periode: [ctx.rentree, e.fin.getUTCFullYear()],
      date_inscription: e.entree,
      date_entree: e.entree,
      date_fin: e.fin,
    },
    contrats,
    is_lock: false,
    validation_errors: [],
    created_at: ctx.now,
    updated_at: ctx.now,
    transmitted_at: ctx.now,
  };
  const options = { organisme: e.organisme, certification: null };

  if (source === "DECA") {
    const effectif = await withComputedFields(
      {
        ...base,
        source: SOURCE_APPRENANT.DECA,
        deca_raw_id: idDeterministe(marqueur),
        apprenant: { ...base.apprenant, ine: null },
      } as WithoutId<IEffectifDECA>,
      options
    );
    return { source, effectif } as const;
  }
  const effectif = await withComputedFields({ ...base, source: SOURCE_APPRENANT.ERP } as WithoutId<IEffectif>, options);
  return { source, effectif } as const;
}

async function construireDepartement(visibles: number, rupturants: number, ctx: Contexte) {
  const effectifs: WithoutId<IEffectif>[] = [];
  const effectifsDECA: WithoutId<IEffectifDECA>[] = [];

  for (let i = 0; i < visibles + rupturants; i++) {
    const profil = i < visibles ? PROFILS_VISIBLES[i % PROFILS_VISIBLES.length] : "RUPTURE";
    const e = eleve(i, profil, ctx);
    for (const source of SOURCES[profil]) {
      const marqueur = `${MARQUEUR}_${ctx.rentree}_${ctx.departementSipa}_${String(i).padStart(5, "0")}_${source}`;
      const doc = await documentDe(e, source, marqueur, ctx);
      if (doc.source === "DECA") effectifsDECA.push(doc.effectif);
      else effectifs.push(doc.effectif);
    }
  }
  return { effectifs, effectifsDECA };
}

const filtreVolume = (departementSipa: string, rentree?: number) => ({
  id_erp_apprenant: { $regex: `^${MARQUEUR}_${rentree ?? "\\d{4}"}_${departementSipa}_` },
});

async function purger(filtre: ReturnType<typeof filtreVolume>) {
  const [effectifs, effectifsDECA] = await Promise.all([
    sipaVnextEffectifsDb().deleteMany(filtre),
    sipaVnextEffectifsDECADb().deleteMany(filtre),
  ]);
  return { effectifs: effectifs.deletedCount, effectifsDECA: effectifsDECA.deletedCount };
}

async function insererParLots<T extends { _id: ObjectId }>(collection: Collection<T>, documents: WithoutId<T>[]) {
  for (let debut = 0; debut < documents.length; debut += TAILLE_LOT) {
    await collection.insertMany(
      documents
        .slice(debut, debut + TAILLE_LOT)
        .map((document) => ({ ...document, _id: new ObjectId() }) as OptionalUnlessRequiredId<T>)
    );
  }
}

interface Options {
  departements: string[];
  visiblesParDepartement?: number;
  rentree?: number;
  dryRun?: boolean;
  cleanup?: boolean;
}

export async function seedSipaVnextVolume({
  departements,
  visiblesParDepartement,
  rentree,
  dryRun = false,
  cleanup = false,
}: Options): Promise<number> {
  if (!departements.length) throw new Error("--departements : au moins un code SIPA attendu, comme 057");
  const codes = departements.map((sipa) => ({ sipa, db: sipaDeptToDb(sipa) }));

  if (cleanup) {
    for (const { sipa } of codes) {
      logger.info({ departement: sipa, ...(await purger(filtreVolume(sipa))) }, "Volume SIPA vnext purgé");
    }
    return 0;
  }

  const visibles = visiblesParDepartement ?? 0;
  if (!Number.isInteger(visibles) || visibles < 1 || visibles > VISIBLES_MAX) {
    throw new Error(`--visibles-par-departement : entier de 1 à ${VISIBLES_MAX} attendu`);
  }
  const annee = rentree ?? 0;
  if (!Number.isInteger(annee) || annee < 2000) {
    throw new Error("--rentree : année de la rentrée sur quatre chiffres attendue");
  }
  const now = new Date();
  const rupturants = jour(annee, 10, 15) <= now ? Math.ceil(visibles / 20) : 0;
  if (!rupturants) logger.warn({ rentree: annee }, "Rentrée à venir : aucun rupturant généré");

  for (const { sipa, db } of codes) {
    const organismes = await organismesDb()
      .find({
        "adresse.departement": db,
        ferme: { $ne: true },
        uai: { $nin: [null, ""] },
        siret: { $ne: "" },
      })
      .sort({ uai: 1, siret: 1 })
      .toArray();
    if (!organismes.length) {
      logger.warn({ departement: sipa }, "Aucun organisme ouvert avec UAI et SIRET : département sauté");
      continue;
    }

    const ctx = { rentree: annee, departementSipa: sipa, rang: rangDepartement(db), organismes, now };
    const { effectifs, effectifsDECA } = await construireDepartement(visibles, rupturants, ctx);
    if (!dryRun) {
      await purger(filtreVolume(sipa, annee));
      await insererParLots(sipaVnextEffectifsDb(), effectifs);
      await insererParLots(sipaVnextEffectifsDECADb(), effectifsDECA);
    }
    logger.info(
      {
        departement: sipa,
        rentree: annee,
        organismes: organismes.length,
        visibles,
        rupturants,
        effectifs: effectifs.length,
        effectifsDECA: effectifsDECA.length,
        dryRun,
      },
      dryRun ? "Volume SIPA vnext simulé (dry-run)" : "Volume SIPA vnext inséré"
    );
  }
  return 0;
}
