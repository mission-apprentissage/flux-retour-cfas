import { capitalize } from "lodash-es";

import { Cle } from "./cle";
import { motFictifLibre } from "./mots";

export type Commune = {
  code_postal: string;
  code_insee: string;
  commune: string;
  departement?: string;
  region?: string;
  academie?: string;
  bassinEmploi?: string;
};

export type AdresseObservee = {
  code_postal?: string | null;
  code_insee?: string | null;
  commune?: string | null;
  departement?: string | null;
  region?: string | null;
  academie?: string | null;
  bassinEmploi?: string | null;
  mission_locale_id?: number | null;
};

export type Lieu = {
  missionLocaleId?: number | null;
  departement?: string | null;
  codeInsee?: string | null;
  codePostal?: string | null;
};

export type Adresse = {
  numero?: number | null;
  repetition_voie?: string | null;
  voie?: string | null;
  complement?: string | null;
  code_postal?: string | null;
  code_insee?: string | null;
  commune?: string | null;
  departement?: string | null;
  region?: string | null;
  academie?: string | null;
  complete?: string | null;
  pays?: string | null;
  bassinEmploi?: string | null;
  mission_locale_id?: number | null;
};

const TYPES_DE_VOIE = ["Rue", "Avenue", "Chemin", "Allée", "Impasse", "Boulevard", "Place", "Route"];
const NUMERO_MAXIMUM = 120;

export function departementDuCodePostal(codePostal: string | null | undefined): string | null {
  if (!codePostal || !/^\d{5}$/.test(codePostal)) {
    return null;
  }
  if (codePostal.startsWith("97") || codePostal.startsWith("98")) {
    return codePostal.slice(0, 3);
  }
  if (codePostal.startsWith("20")) {
    return Number(codePostal) < 20200 ? "2A" : "2B";
  }
  return codePostal.slice(0, 2);
}

function sansVide<T extends object>(objet: T): T {
  return Object.fromEntries(Object.entries(objet).filter(([, valeur]) => valeur !== undefined)) as T;
}

export class TableCommunes {
  readonly #parMissionLocale = new Map<number, Map<string, Commune>>();
  readonly #parDepartement = new Map<string, Map<string, Commune>>();
  readonly #missionsLocalesParInsee = new Map<string, Map<number, number>>();
  readonly #figees = new Map<string, Commune[]>();

  observer(adresse: AdresseObservee | null | undefined): void {
    if (!adresse?.code_postal || !adresse.code_insee || !adresse.commune) {
      return;
    }
    const departement = adresse.departement ?? departementDuCodePostal(adresse.code_postal);
    const commune: Commune = sansVide({
      code_postal: adresse.code_postal,
      code_insee: adresse.code_insee,
      commune: adresse.commune,
      departement: departement ?? undefined,
      region: adresse.region ?? undefined,
      academie: adresse.academie ?? undefined,
      bassinEmploi: adresse.bassinEmploi ?? undefined,
    });
    const cle = `${commune.code_insee}|${commune.code_postal}`;
    this.#figees.clear();
    if (adresse.mission_locale_id) {
      const communes = this.#parMissionLocale.get(adresse.mission_locale_id) ?? new Map();
      communes.set(cle, communes.get(cle) ?? commune);
      this.#parMissionLocale.set(adresse.mission_locale_id, communes);
      const missionsLocales = this.#missionsLocalesParInsee.get(commune.code_insee) ?? new Map();
      missionsLocales.set(adresse.mission_locale_id, (missionsLocales.get(adresse.mission_locale_id) ?? 0) + 1);
      this.#missionsLocalesParInsee.set(commune.code_insee, missionsLocales);
    }
    if (departement) {
      const communes = this.#parDepartement.get(departement) ?? new Map();
      communes.set(cle, communes.get(cle) ?? commune);
      this.#parDepartement.set(departement, communes);
    }
  }

  missionLocaleDeLInsee(codeInsee: string | null | undefined): number | null {
    const missionsLocales = codeInsee ? this.#missionsLocalesParInsee.get(codeInsee) : undefined;
    if (!missionsLocales) {
      return null;
    }
    return [...missionsLocales.entries()].sort(([a, na], [b, nb]) => nb - na || a - b)[0][0];
  }

  #candidates(type: "ml" | "dep", cle: string | number, source: Map<string, Commune> | undefined): Commune[] {
    const nom = `${type}|${cle}`;
    const existantes = this.#figees.get(nom);
    if (existantes) {
      return existantes;
    }
    const communes = [...(source?.entries() ?? [])].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, c]) => c);
    this.#figees.set(nom, communes);
    return communes;
  }

  tirer(cle: Cle, identite: string, lieu: Lieu): Commune | null {
    const missionLocaleId = lieu.missionLocaleId ?? this.missionLocaleDeLInsee(lieu.codeInsee);
    const parMissionLocale = missionLocaleId
      ? this.#candidates("ml", missionLocaleId, this.#parMissionLocale.get(missionLocaleId))
      : [];
    const departement = lieu.departement ?? departementDuCodePostal(lieu.codePostal);
    const candidates =
      parMissionLocale.length > 0
        ? parMissionLocale
        : departement
          ? this.#candidates("dep", departement, this.#parDepartement.get(departement))
          : [];
    if (candidates.length === 0) {
      return null;
    }
    return candidates[cle.entier("commune", candidates.length, identite)];
  }

  get tailles() {
    return { missionsLocales: this.#parMissionLocale.size, departements: this.#parDepartement.size };
  }
}

const CHAMPS_TEXTE_ADRESSE = [
  "repetition_voie",
  "voie",
  "complement",
  "code_postal",
  "code_insee",
  "commune",
  "departement",
  "region",
  "academie",
  "complete",
  "pays",
  "bassinEmploi",
] as const;
const CHAMPS_NOMBRE_ADRESSE = ["numero", "mission_locale_id"] as const;

export function adresseTypee(valeur: unknown): Adresse | null | undefined {
  if (valeur === null || valeur === undefined) {
    return valeur;
  }
  if (typeof valeur !== "object" || Array.isArray(valeur)) {
    return null;
  }
  const source = valeur as Record<string, unknown>;
  const adresse: Record<string, unknown> = {};
  for (const champ of CHAMPS_TEXTE_ADRESSE) {
    if (typeof source[champ] === "string" || source[champ] === null) {
      adresse[champ] = source[champ];
    }
  }
  for (const champ of CHAMPS_NOMBRE_ADRESSE) {
    if (typeof source[champ] === "number" || source[champ] === null) {
      adresse[champ] = source[champ];
    }
  }
  return adresse as Adresse;
}

export function voieFictive(cle: Cle, identite: string): string {
  const type = TYPES_DE_VOIE[cle.entier("type-voie", TYPES_DE_VOIE.length, identite)];
  return `${type} ${capitalize(motFictifLibre(cle, "voie", identite))}`;
}

export function numeroFictif(cle: Cle, identite: string): number {
  return 1 + cle.entier("numero", NUMERO_MAXIMUM, identite);
}

export function adresseFictive<A extends Adresse>(
  cle: Cle,
  communes: TableCommunes,
  identite: string,
  adresse: A | null | undefined,
  missionLocaleParDefaut?: number | null
): A | null | undefined {
  if (!adresse) {
    return adresse;
  }
  const tiree = communes.tirer(cle, identite, {
    missionLocaleId: adresse.mission_locale_id ?? missionLocaleParDefaut,
    departement: adresse.departement,
    codeInsee: adresse.code_insee,
    codePostal: adresse.code_postal,
  });
  const avecCommune = Boolean(adresse.code_postal || adresse.code_insee || adresse.commune);
  const numero = adresse.numero !== undefined && adresse.numero !== null ? numeroFictif(cle, identite) : adresse.numero;
  const voie = adresse.voie ? voieFictive(cle, identite) : adresse.voie;
  const lieu =
    avecCommune && tiree
      ? {
          code_postal: tiree.code_postal,
          code_insee: tiree.code_insee,
          commune: tiree.commune,
          departement: tiree.departement ?? adresse.departement,
          region: tiree.region ?? adresse.region,
          academie: tiree.academie ?? adresse.academie,
          bassinEmploi: tiree.bassinEmploi,
        }
      : {
          code_postal: avecCommune ? null : adresse.code_postal,
          code_insee: avecCommune ? null : adresse.code_insee,
          commune: undefined,
          departement: adresse.departement,
          region: adresse.region,
          academie: adresse.academie,
          bassinEmploi: undefined,
        };
  const complete = adresse.complete
    ? [numero, voie, lieu.code_postal, lieu.commune]
        .filter((morceau) => morceau !== undefined && morceau !== null && morceau !== "")
        .join(" ")
    : adresse.complete;
  return sansVide({
    numero,
    repetition_voie: undefined,
    voie,
    complement: undefined,
    ...lieu,
    complete,
    pays: adresse.pays,
    mission_locale_id: adresse.mission_locale_id,
  }) as A;
}

export function adresseReduite<A extends Adresse>(adresse: A | null | undefined): A | null | undefined {
  if (!adresse) {
    return adresse;
  }
  return sansVide({
    departement: adresse.departement ?? departementDuCodePostal(adresse.code_postal) ?? undefined,
    region: adresse.region,
    academie: adresse.academie,
    pays: adresse.pays,
  }) as A;
}

export function codePostalDeNaissanceReduit<T extends string | null | undefined>(codePostal: T): T | null {
  if (typeof codePostal === "string" && codePostal.startsWith("99")) {
    return codePostal;
  }
  return codePostal === undefined ? codePostal : null;
}
