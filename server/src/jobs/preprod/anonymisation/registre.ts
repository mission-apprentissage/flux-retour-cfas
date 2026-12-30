import type { Filter } from "mongodb";
import { zodToMongoSchema } from "shared";

import { modelDescriptors } from "@/common/model/collections";

import { compilerArbre, type Arbre, type Regles } from "./arbre";
import { PERSONNE_ABSENTE, type Outils, type Personne } from "./contexte";
import { personneDuVoeu, reglesVoeuxAffelnet } from "./regles/affelnet";
import {
  observerCompte,
  personneDuCompte,
  reglesBrevoSyncSettings,
  reglesConnexionInvitations,
  reglesDemandesActivationCfa,
  reglesInvitations,
  reglesInvitationsArchive,
  reglesMissionLocaleCfaInvitations,
  reglesUsersMigration,
} from "./regles/comptes";
import { observerEffectif, personneDeLEffectif, reglesEffectif, reglesEffectifArchive } from "./regles/effectif";
import { personneDeLaFile, reglesFileErp } from "./regles/file-erp";
import {
  observerSuiviMissionLocale,
  personneDuSuivi,
  reglesFranceTravailEffectif,
  reglesMissionLocaleEffectif,
  reglesMissionLocaleEffectifLog,
} from "./regles/mission-locale";
import { reglesOrganisations, reglesOrganismes } from "./regles/structures";

export const JOURS_FILE_ERP = 30;
const JOUR_MS = 86_400_000;

export type Anonymisation = {
  mode: "anonymiser";
  regles: Regles;
  personne: (document: unknown, outils: Outils) => Personne;
  observer?: (document: unknown, outils: Outils) => void;
  filtre?: () => Filter<Record<string, unknown>>;
};

export type Entree = { mode: "copier" } | { mode: "vider" } | Anonymisation;

const copier: Entree = { mode: "copier" };
const vider: Entree = { mode: "vider" };
const sansPersonne = () => PERSONNE_ABSENTE;

function anonymiser(
  regles: Regles,
  personne: Anonymisation["personne"] = sansPersonne,
  options: Pick<Anonymisation, "observer" | "filtre"> = {}
): Anonymisation {
  return { mode: "anonymiser", regles, personne, ...options };
}

export const REGISTRE: Record<string, Entree> = {
  effectifs: anonymiser(reglesEffectif, personneDeLEffectif, { observer: observerEffectif }),
  effectifsArchive: anonymiser(reglesEffectifArchive, personneDeLEffectif, { observer: observerEffectif }),
  effectifsDECA: anonymiser(reglesEffectif, personneDeLEffectif, { observer: observerEffectif }),
  effectifsQueue: anonymiser(reglesFileErp, personneDeLaFile, {
    filtre: () => ({ created_at: { $gte: new Date(Date.now() - JOURS_FILE_ERP * JOUR_MS) } }),
  }),
  missionLocaleEffectif: anonymiser(reglesMissionLocaleEffectif, personneDuSuivi, {
    observer: observerSuiviMissionLocale,
  }),
  missionLocaleEffectifLog: anonymiser(reglesMissionLocaleEffectifLog),
  franceTravailEffectif: anonymiser(reglesFranceTravailEffectif, personneDuSuivi),
  voeuxAffelnet: anonymiser(reglesVoeuxAffelnet, personneDuVoeu),
  usersMigration: anonymiser(reglesUsersMigration, personneDuCompte, { observer: observerCompte }),
  invitations: anonymiser(reglesInvitations, personneDuCompte),
  invitationsArchive: anonymiser(reglesInvitationsArchive, personneDuCompte),
  connexionInvitations: anonymiser(reglesConnexionInvitations),
  demandesActivationCfa: anonymiser(reglesDemandesActivationCfa, sansPersonne, { observer: observerCompte }),
  missionLocaleCfaInvitations: anonymiser(reglesMissionLocaleCfaInvitations),
  organismes: anonymiser(reglesOrganismes),
  organisations: anonymiser(reglesOrganisations),
  brevoSyncSettings: anonymiser(reglesBrevoSyncSettings),

  auditLogs: vider,
  jwtSessions: vider,
  "job_processor.jobs": vider,
  "job_processor.workers": vider,
  telechargementListeNomLogs: vider,
  sipaUsers: vider,
  sipaVnextUsers: vider,
  sipaVnextEffectifs: vider,
  sipaVnextEffectifsDECA: vider,
  rateLimits: vider,

  changelog: copier,
  formationsCatalogue: copier,
  formationV2: copier,
  rncp: copier,
  opcos: copier,
  opcoRncp: copier,
  regions: copier,
  reseaux: copier,
  romeSecteurActivites: copier,
  communesVoies: copier,
  erp: copier,
  transmissionDailyReport: copier,
  missionLocaleStats: copier,
  missionLocaleStatsPurges: copier,
  effectifsPurgesStats: copier,
  missionLocaleEffectifsPurgesStats: copier,
  brevoContactList: copier,
};

export const COLLECTIONS_HORS_DESCRIPTEURS = [
  "changelog",
  "erp",
  "rateLimits",
  "job_processor.jobs",
  "job_processor.workers",
];

export function arbreDe(collection: string): Arbre {
  const entree = REGISTRE[collection];
  const descripteur = modelDescriptors.find(({ collectionName }) => collectionName === collection);
  if (!entree || entree.mode !== "anonymiser" || !descripteur) {
    throw new Error(`Pas de règles d'anonymisation pour ${collection}`);
  }
  return compilerArbre(zodToMongoSchema(descripteur.zod), entree.regles);
}
