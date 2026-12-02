import { z } from "zod";

/** Périodes de l'API publique, inchangées : les suivantes sont réservées aux pages connectées. */
export const zPublicStatsPeriod = z.enum(["30days", "3months", "all"]);

/** Première année proposée en « Depuis janvier <année> » ; une option s'ajoute à chaque nouvelle année. */
export const STATS_PREMIERE_ANNEE = 2026;

export type StatsPeriodDepuis = `since-${number}`;

export const statsPeriodDepuis = (annee: number): StatsPeriodDepuis => `since-${annee}`;

export const anneeDePeriodeDepuis = (period: string): number | null => {
  const match = /^since-(\d{4})$/.exec(period);
  return match ? Number(match[1]) : null;
};

/** Années proposées en « Depuis janvier <année> », de la plus récente à la plus ancienne. */
export const anneesDepuis = (now: Date = new Date()): number[] =>
  Array.from(
    { length: Math.max(0, now.getUTCFullYear() - STATS_PREMIERE_ANNEE + 1) },
    (_, index) => now.getUTCFullYear() - index
  );

const zStatsPeriodDepuis = z.custom<StatsPeriodDepuis>((value) => {
  const annee = typeof value === "string" ? anneeDePeriodeDepuis(value) : null;
  return annee !== null && anneesDepuis().includes(annee);
}, "Période invalide");

export const zStatsPeriod = z.union([z.enum(["30days", "3months", "6months", "all"]), zStatsPeriodDepuis]);
export type StatsPeriod = z.output<typeof zStatsPeriod>;

const STATS_SEGMENTS = ["all", "rupture", "collab"] as const;
export const zStatsSegment = z.enum(STATS_SEGMENTS);
export type StatsSegment = z.output<typeof zStatsSegment>;

const zStatWithVariation = z.object({
  current: z.number(),
  variation: z.string(),
});

const zSegmentTranches = z.object({
  rdv_pris: z.number(),
  projet_pro_securise: z.number(),
  ne_souhaite_pas_accompagnement: z.number(),
  a_recontacter: z.number(),
  injoignable: z.number(),
  autre: z.number(),
});

export type ISegmentTranches = z.output<typeof zSegmentTranches>;

const zTimeSeriesPoint = z.object({
  date: z.date(),
  stats: z.array(
    z.object({
      total: z.number(),
      total_a_traiter: z.number(),
      total_traites: z.number(),
    })
  ),
});

export type ITimeSeriesPoint = z.output<typeof zTimeSeriesPoint>;

const zRupturantsSummary = z.object({
  a_traiter: zStatWithVariation,
  traites: zStatWithVariation,
  total: z.number(),
});

export type IRupturantsSummary = z.output<typeof zRupturantsSummary>;

const zDetailsDossiersTraitesV2 = z.object({
  rdv_pris: zStatWithVariation,
  projet_pro_securise: zStatWithVariation,
  ne_souhaite_pas_accompagnement: zStatWithVariation,
  a_recontacter: zStatWithVariation,
  injoignable: zStatWithVariation,
  autre: zStatWithVariation,
  total: z.number(),
});

export type IDetailsDossiersTraitesV2 = z.output<typeof zDetailsDossiersTraitesV2>;

const zDossiersTraitesStatsResponse = z.object({
  detailsV2: zDetailsDossiersTraitesV2,
  traites: z.number(),
  deja_connu_accompagne: z.number().nullable(),
  evaluationDate: z.date(),
  period: zStatsPeriod,
  segment: zStatsSegment,
});

export type IDossiersTraitesStatsResponse = z.output<typeof zDossiersTraitesStatsResponse>;

const zRegionStats = z.object({
  code: z.string(),
  nom: z.string(),
  ml_total: z.number(),
  ml_activees: z.number(),
  ml_activees_delta: z.number(),
  ml_engagees: z.number(),
  ml_engagees_delta: z.number(),
  engagement_rate: z.number(),
  a_traiter: z.number().optional(),
  traites: z.number().optional(),
  traites_variation: z.string().optional(),
});

export type IRegionStats = z.output<typeof zRegionStats>;

/** Code de la ligne regroupant les ML sans département renseigné. */
export const UNKNOWN_DEPARTEMENT_CODE = "inconnu";

/** Code de la ligne regroupant les CFA sans région, pour que la somme des régions égale le national. */
export const UNKNOWN_REGION_CODE = "inconnu";

export type IDepartementStats = IRegionStats;

const zTraitementStatsData = z.object({
  total: z.number(),
  total_contacte: z.number(),
  total_repondu: z.number(),
  total_accompagne: z.number(),
});

const zTraitementStatsResponse = z.object({
  latest: zTraitementStatsData,
  first: zTraitementStatsData,
  /** Variation de chaque cumul : ajouts de la période comparés à la période précédente (vide sans période comparable). */
  variations: z.record(zTraitementStatsData.keyof(), z.string()),
  evaluationDate: z.date(),
  period: zStatsPeriod,
  segment: zStatsSegment,
});

export type ITraitementStatsResponse = z.output<typeof zTraitementStatsResponse>;

const zMissionLocaleTraitementStats = z.object({
  id: z.string(),
  nom: z.string(),
  region_code: z.string(),
  region_nom: z.string(),
  total_jeunes: z.number(),
  a_traiter: z.number(),
  traites: z.number(),
  pourcentage_traites: z.number(),
  pourcentage_evolution: z.string(),
  details: zSegmentTranches,
  delai_moyen_jours: z.number().nullable(),
  derniere_activite: z.date().nullable(),
  jours_depuis_activite: z.number().nullable(),
  is_activated: z.boolean(),
  is_engaged: z.boolean(),
  departement_code: z.string().nullish(),
});

export const TRAITEMENT_ML_SORT_FIELDS = [
  "nom",
  "total_jeunes",
  "a_traiter",
  "traites",
  "pourcentage_traites",
  "derniere_activite",
  "jours_depuis_activite",
  "delai_moyen_jours",
] as const;
export const zTraitementMlSortBy = z.enum(TRAITEMENT_ML_SORT_FIELDS);
export type TraitementMlSortBy = z.output<typeof zTraitementMlSortBy>;

const zTraitementMLStatsResponse = z.object({
  data: z.array(zMissionLocaleTraitementStats),
  pagination: z.object({
    page: z.number(),
    limit: z.number(),
    total: z.number(),
    totalPages: z.number(),
  }),
  period: zStatsPeriod,
  segment: zStatsSegment,
});

export type ITraitementMLStatsResponse = z.output<typeof zTraitementMLStatsResponse>;

const zTraitementRegionStats = z.object({
  code: z.string(),
  nom: z.string(),
  total_jeunes: z.number(),
  a_traiter: z.number(),
  traites: z.number(),
  pourcentage_traites: z.number(),
  ml_actives: z.number(),
});

export type ITraitementRegionStats = z.output<typeof zTraitementRegionStats>;

const zCollaborationObjectifs = z.object({
  mobilite: z.number(),
  logement: z.number(),
  sante: z.number(),
  finance: z.number(),
  administratif: z.number(),
  social_familial: z.number(),
  reorientation: z.number(),
  recherche_emploi: z.number(),
  autre: z.number(),
});

export type ICollaborationObjectifs = z.output<typeof zCollaborationObjectifs>;

const zCollabSituations = z.object({
  rupture: z.number(),
  abandon: z.number(),
  prevention_inevitable: z.number(),
  prevention_tres_eleve: z.number(),
  prevention_modere: z.number(),
  besoin_aide_hors_rupture: z.number(),
  total: z.number(),
});

export type ICollabSituations = z.output<typeof zCollabSituations>;

const zCollabSituationsVariations = z.object({
  rupture: z.string(),
  abandon: z.string(),
  prevention_inevitable: z.string(),
  prevention_tres_eleve: z.string(),
  prevention_modere: z.string(),
  besoin_aide_hors_rupture: z.string(),
});

export type ICollabSituationsVariations = z.output<typeof zCollabSituationsVariations>;

const zCollaborationSegmentStats = z.object({
  evaluationDate: z.date(),
  period: zStatsPeriod,
  cfa_ayant_collabore: zStatWithVariation,
  jeunes_envoyes: zStatWithVariation,
  jeunes_contactes: zStatWithVariation,
  jeunes_accompagnement_accepte: zStatWithVariation,
  resultats: zDetailsDossiersTraitesV2,
  part_deja_connus: z.number(),
  delai_moyen_jours: z.number().nullable(),
  situations: zCollabSituations,
  situations_variations: zCollabSituationsVariations,
  objectifs: zCollaborationObjectifs.extend({ total_dossiers: z.number() }),
});

export type ICollaborationSegmentStats = z.output<typeof zCollaborationSegmentStats>;

const zMissionLocaleExportData = z.object({
  region_nom: z.string(),
  nom: z.string(),
  siret: z.string().nullable(),
  total_jeunes: z.number(),
  a_traiter: z.number(),
  traites: z.number(),
  pourcentage_traites: z.number(),
  pourcentage_a_recontacter: z.number(),
  pourcentage_rdv_pris: z.number(),
  pourcentage_connu_ml: z.number(),
  date_activation: z.date().nullable(),
  derniere_activite: z.date().nullable(),
  rdv_pris: z.number(),
  nouveau_projet: z.number(),
  contacte_sans_retour: z.number(),
  injoignables: z.number(),
  coordonnees_incorrectes: z.number(),
  autre_avec_contact: z.number(),
  cherche_contrat: z.number(),
  reorientation: z.number(),
  ne_veut_pas_accompagnement: z.number(),
  collab_total: z.number(),
  collab_non_traite: z.number(),
  collab_traite: z.number(),
  collab_a_recontacter: z.number(),
});

const zRegionExportData = z.object({
  region_nom: z.string(),
  total_jeunes: z.number(),
  a_traiter: z.number(),
  traites: z.number(),
  pourcentage_traites: z.number(),
  pourcentage_a_recontacter: z.number(),
  pourcentage_rdv_pris: z.number(),
  pourcentage_connu_ml: z.number(),
  ml_actives: z.number(),
  derniere_activite: z.date().nullable(),
  rdv_pris: z.number(),
  nouveau_projet: z.number(),
  contacte_sans_retour: z.number(),
  injoignables: z.number(),
  coordonnees_incorrectes: z.number(),
  autre_avec_contact: z.number(),
  cherche_contrat: z.number(),
  reorientation: z.number(),
  ne_veut_pas_accompagnement: z.number(),
  collab_total: z.number(),
  collab_non_traite: z.number(),
  collab_traite: z.number(),
  collab_a_recontacter: z.number(),
});

const zSegmentExportRow = z.object({
  region_nom: z.string(),
  departement_code: z.string().nullable(),
  departement_nom: z.string(),
  nom: z.string(),
  siret: z.string().nullable(),
  date_activation: z.date().nullable(),
  derniere_activite: z.date().nullable(),
  total_jeunes: z.number(),
  a_traiter: z.number(),
  traites: z.number(),
  pourcentage_traites: z.number(),
  repondu: z.number(),
  rdv_pris: z.number(),
  rdv_pris_decouverts: z.number(),
  projet_pro_securise: z.number(),
  ne_souhaite_pas_accompagnement: z.number(),
  a_recontacter: z.number(),
  injoignable: z.number(),
  autre: z.number(),
  deja_connu_accompagne: z.number(),
});

export type ISegmentExportRow = z.output<typeof zSegmentExportRow>;

const zCollabSegmentExportRow = zSegmentExportRow.extend({
  situation_rupture: z.number(),
  situation_abandon: z.number(),
  situation_prevention_inevitable: z.number(),
  situation_prevention_tres_eleve: z.number(),
  situation_prevention_modere: z.number(),
  situation_besoin_aide_hors_rupture: z.number(),
  delai_moyen_jours: z.number().nullable(),
});

export type ICollabSegmentExportRow = z.output<typeof zCollabSegmentExportRow>;

const zTraitementExportResponse = z.object({
  mlData: z.array(zMissionLocaleExportData),
  regionData: z.array(zRegionExportData),
  rows_rupture: z.array(zSegmentExportRow),
  rows_collab: z.array(zCollabSegmentExportRow),
  exportDate: z.date(),
});

export type ITraitementExportResponse = z.output<typeof zTraitementExportResponse>;

const zWhatsAppStats = z.object({
  summary: z.object({
    totalSent: z.number(),
    responseRate: z.number(),
    totalResponses: z.number(),
    failed: z.number(),
  }),
  responseDistribution: z.object({
    callback: z.number(),
    no_help: z.number(),
    no_response: z.number(),
    opted_out: z.number(),
  }),
  callbackOutcomes: z.object({
    rdv_pris: z.number(),
    nouveau_projet: z.number(),
    deja_accompagne: z.number(),
    injoignable: z.number(),
    coordonnees_incorrect: z.number(),
    autre: z.number(),
    en_attente: z.number(),
  }),
});

export type IWhatsAppStats = z.output<typeof zWhatsAppStats>;

const zPrequalifStats = z.object({
  period: z.string(),
  volume: z.object({
    total_sent: z.number(),
    sent_by_mode: z.object({ backfill: z.number(), daily: z.number() }),
    failed_send: z.number(),
    opted_out: z.number(),
  }),
  responses: z.object({
    yes_count: z.number(),
    no_count: z.number(),
    no_response: z.number(),
    auto_reply_sent: z.number(),
    response_rate: z.number(),
    yes_rate: z.number(),
    opt_out_rate: z.number(),
  }),
  rdv_tracking: z.object({
    tokens_generated: z.number(),
    total_clicks: z.number(),
    unique_clickers: z.number(),
    click_rate: z.number(),
  }),
  ml_activation: z.object({ ml_with_rdv_url: z.number(), ml_total: z.number() }),
});

export type IPrequalifStats = z.output<typeof zPrequalifStats>;

const zCfaStatVariationAbsolue = z.object({
  current: z.number(),
  variation: z.number().describe("Écart absolu de CFA sur les 30 derniers jours"),
});

const zCfaAdoptionStats = z.object({
  estimation: z.number(),
  eligibles: z.number(),
  avec_compte: zCfaStatVariationAbsolue,
  avec_collaboration: zCfaStatVariationAbsolue,
});

export type ICfaAdoptionStats = z.output<typeof zCfaAdoptionStats>;

const CFA_LISTES = ["a_acquerir", "a_mobiliser", "a_completer", "a_relancer"] as const;
export const zCfaListe = z.enum(CFA_LISTES);
export type CfaListe = z.output<typeof zCfaListe>;

const zCfaDeploiementStats = z.object({
  a_acquerir: z.number(),
  a_mobiliser: z.number(),
  a_completer: z.number(),
  a_relancer: z.number(),
});

export type ICfaDeploiementStats = z.output<typeof zCfaDeploiementStats>;

export const CFA_ETABLISSEMENTS_SORT_FIELDS = ["nom", "eligible", "compte", "collaborations", "activite"] as const;
export const zCfaEtablissementsSortBy = z.enum(CFA_ETABLISSEMENTS_SORT_FIELDS);
export type CfaEtablissementsSortBy = z.output<typeof zCfaEtablissementsSortBy>;

const zCfaEligibilite = z.enum(["oui", "non", "a_completer"]);
export type CfaEligibilite = z.output<typeof zCfaEligibilite>;

const zCfaEtablissement = z.object({
  id: z.string(),
  nom: z.string().nullable(),
  uai: z.string().nullable(),
  siret: z.string(),
  nature: z.string().nullable(),
  qualiopi: z.boolean().nullable(),
  region: z.string().nullable(),
  departement: z.string().nullable(),
  adresse: z
    .object({ code_postal: z.string().nullish(), commune: z.string().nullish(), complete: z.string().nullish() })
    .nullable(),
  eligible_collab: zCfaEligibilite,
  compte_tba: z.boolean(),
  collab_active: z.boolean(),
  nb_collaborations: z.number(),
  derniere_activite: z.date().nullable(),
});

export type ICfaEtablissement = z.output<typeof zCfaEtablissement>;
/** Export : `contacts_admin` vaut `null` quand le périmètre de l'utilisateur ne l'autorise pas à voir les contacts. */
export type ICfaEtablissementExport = ICfaEtablissement & { contacts_admin: string[] | null };

export interface IWebinaireAVenir {
  id: string;
  date_debut: Date;
  /** « Alexandra.D » */
  organisateur: string;
  /** « DDETS Gironde » */
  organisation: string;
}

/** `selectionnable` : le CFA peut être invité à un webinaire par l'utilisateur (éligible « Oui », dans son périmètre). */
/** Résultat de la création de la salle Visio d'un webinaire ; `lien` vaut `null` quand elle n'a pas pu être créée. */
export interface IWebinaireVisio {
  lien: string | null;
  room_id: string | null;
  raison: "non_configure" | "domaine_non_autorise" | "utilisateur_inconnu" | "indisponible" | null;
}

export type ICfaEtablissementListe = ICfaEtablissement & {
  webinaires_a_venir: IWebinaireAVenir[];
  selectionnable: boolean;
};

/** CFA d'une sélection déjà invité à au moins un webinaire à venir : l'organisateur doit trancher. */
export type ICfaDejaInvite = Pick<ICfaEtablissement, "id" | "nom" | "uai" | "siret" | "adresse"> & {
  webinaires_a_venir: IWebinaireAVenir[];
};

/** Destinataires d'une invitation : CFA joignables parmi les CFA retenus, et adresses distinctes de leurs contacts admin. */
export interface IWebinaireDestinataires {
  cfa: number;
  destinataires: number;
}

export interface ICfaEtablissementsResponse {
  data: ICfaEtablissementListe[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

const zCollaborationMois = z.object({
  mois: z.string().describe("AAAA-MM, mois d'envoi de la collaboration (Europe/Paris)"),
  envoyes: z.number(),
  contactes: z.number(),
  acceptes: z.number(),
});

export type ICollaborationMois = z.output<typeof zCollaborationMois>;

export interface ICollaborationMensuelStats {
  mois: ICollaborationMois[];
  period: StatsPeriod;
}

export interface ICfaNpsStats {
  note_moyenne: number | null;
  total_reponses: number;
  utilisateurs: number;
  cfa: number;
}

export const CFA_INJOIGNABLES_SORT_FIELDS = ["nom", "localisation", "taux"] as const;
export const zCfaInjoignablesSortBy = z.enum(CFA_INJOIGNABLES_SORT_FIELDS);
export type CfaInjoignablesSortBy = z.output<typeof zCfaInjoignablesSortBy>;

export interface ICfaInjoignablesRow {
  organisme_id: string;
  nom: string | null;
  uai: string | null;
  siret: string;
  adresse: { code_postal?: string | null; commune?: string | null; complete?: string | null } | null;
  traites: number;
  injoignables: number;
  taux: number;
}

export const COLLAB_DOSSIER_STATUTS = ["a_traiter", "a_recontacter", "traite"] as const;
export type CollabDossierStatut = (typeof COLLAB_DOSSIER_STATUTS)[number];

export const COLLAB_DOSSIER_DELAIS = ["0_10", "11_20", "21_30", "30_plus"] as const;
export type CollabDossierDelai = (typeof COLLAB_DOSSIER_DELAIS)[number];

export const COLLAB_DOSSIER_RESULTATS = [
  "rdv_pris",
  "projet_pro_securise",
  "ne_souhaite_pas_accompagnement",
  "a_recontacter",
  "injoignable",
  "autre",
] as const;
export type CollabDossierResultat = (typeof COLLAB_DOSSIER_RESULTATS)[number];

export interface ICollaborationDossierStructure {
  id: string;
  nom: string | null;
  commune: string | null;
}

/** Dossier de collaboration affiché aux profils indicateurs : seuls le prénom et le nom du jeune sont exposés. */
export interface ICollaborationDossier {
  id: string;
  /** Identifiant de l'effectif, utilisé par la page de détail du CFA. */
  effectif_id: string;
  /** Renseigné par la liste des collaborations : le CFA émetteur peut être imité en lecture seule. */
  peut_imiter?: boolean;
  jeune: { prenom: string | null; nom: string | null };
  mission_locale: ICollaborationDossierStructure;
  cfa: ICollaborationDossierStructure;
  statut: CollabDossierStatut;
  situation: string | null;
  motifs: string[];
  resultat: CollabDossierResultat | null;
  date_envoi: Date;
  delai_jours: number;
  traite_par_ml: boolean;
}

export interface ICollaborationDossiersResponse {
  total: number;
  pagination: { page: number; limit: number; total_pages: number };
  data: ICollaborationDossier[];
  filtres: { cfa: ICollaborationDossierStructure[]; ml: ICollaborationDossierStructure[] };
}

/** Longueur minimale d'une recherche d'établissements : en dessous, aucune requête n'est lancée. */
export const RECHERCHE_LONGUEUR_MIN = 3;

interface IRechercheResultatBase {
  id: string;
  nom: string | null;
  adresse: { code_postal: string | null; commune: string | null; complete: string | null };
  derniere_activite: Date | null;
}

export interface IRechercheResultatCfa extends IRechercheResultatBase {
  type: "cfa";
  uai: string | null;
  siret: string;
  compte_tba: boolean;
  invitations_recues: number;
  collaborations_envoyees: number;
}

export interface IRechercheResultatMl extends IRechercheResultatBase {
  type: "ml";
  compte_tba: boolean;
  ruptures: { a_traiter: number; traites: number };
  collaborations: { recues: number; traitees: number };
}

export type IRechercheResultat = IRechercheResultatCfa | IRechercheResultatMl;

export interface IRechercheResponse {
  total: number;
  pagination: { page: number; limit: number; total_pages: number };
  data: IRechercheResultat[];
}

/** Seuils des alertes d'activité de la fiche Mission Locale. */
export const ML_ALERTE_SEUILS = {
  delai_collab_jours: 10,
  a_recontacter: 30,
  inactivite_jours: 14,
} as const;

export const ML_ALERTE_TYPES = [
  "delai_collab",
  "a_recontacter",
  "collab_sans_compte",
  "non_engagee",
  "inactive",
] as const;
export type IMlAlerteType = (typeof ML_ALERTE_TYPES)[number];

export interface IMlAlerte {
  type: IMlAlerteType;
  valeur: number | null;
}

/** Croisement des dossiers de collaboration (situation du jeune ou objectif) avec la réponse de la ML. */
export interface ICollabCorrelationRow {
  cle: string;
  total: number;
  traites: number;
  resultats: Record<CollabDossierResultat, number>;
}

export interface ICollabCorrelationsResponse {
  situations: ICollabCorrelationRow[];
  objectifs: ICollabCorrelationRow[];
}

/** Listes d'alertes sur les Missions Locales d'un territoire (vues admin des onglets Ruptures et Collaborations). */
export const ML_ALERTE_LISTE_TYPES = ["non_engagee", "delai_collab", "a_recontacter", "collab_sans_compte"] as const;
export type MlAlerteListeType = (typeof ML_ALERTE_LISTE_TYPES)[number];

export const ML_ALERTE_LISTE_SORT_BY = [
  "nom",
  "localisation",
  "total_jeunes",
  "a_traiter",
  "a_recontacter",
  "pourcentage_traites",
  "delai_moyen_jours",
  "activite",
] as const;
export type MlAlerteListeSortBy = (typeof ML_ALERTE_LISTE_SORT_BY)[number];

export interface IMlAlerteListeRow {
  id: string;
  nom: string;
  code_postal: string | null;
  commune: string | null;
  total_jeunes: number;
  a_traiter: number;
  a_recontacter: number;
  pourcentage_traites: number;
  delai_moyen_jours: number | null;
  jours_depuis_activite: number | null;
  is_activated: boolean;
}

export interface IMlAlerteListeResponse {
  total: number;
  pagination: { page: number; limit: number; total_pages: number };
  data: IMlAlerteListeRow[];
}

export interface IMlFicheIndicateurs {
  premier_compte_at: Date | null;
  derniere_activite_at: Date | null;
  taux_traitement: number | null;
  is_engaged: boolean;
  alertes: IMlAlerte[];
}

export const COLLAB_CFA_ORIGINE_SORT_BY = ["collaborations", "localisation", "nom"] as const;
export type CollabCfaOrigineSortBy = (typeof COLLAB_CFA_ORIGINE_SORT_BY)[number];

export interface ICollabCfaOrigineRow {
  organisme_id: string;
  nom: string | null;
  uai: string | null;
  siret: string | null;
  code_postal: string | null;
  commune: string | null;
  adresse: string | null;
  collaborations: number;
  /** Faux si l'organisme d'origine n'est plus dans le référentiel : pas de fiche à ouvrir. */
  organisme_connu: boolean;
}

export interface ICollabCfaOrigineResponse {
  total: number;
  pagination: { page: number; limit: number; total_pages: number };
  data: ICollabCfaOrigineRow[];
}

export interface ICfaFicheContactReferent {
  civility: string | null;
  nom: string | null;
  prenom: string | null;
  fonction: string | null;
  telephone: string | null;
  email: string | null;
}

export interface ICfaFicheSourceDonnees {
  deca: boolean;
  erps: string[];
  fichier: boolean;
  erreurs_transmission: boolean;
}

export interface ICfaFiche {
  id: string;
  nom: string | null;
  raison_sociale: string | null;
  uai: string | null;
  siret: string;
  nature: string | null;
  qualiopi: boolean;
  ferme: boolean;
  adresse: { complete: string | null; code_postal: string | null; commune: string | null };
  courriels_referentiel: string[];
  source_donnees: ICfaFicheSourceDonnees;
  has_account: boolean;
  collabore: boolean;
  derniere_activite_at: Date | null;
  alertes: Array<{ type: "invitations_sans_compte"; valeur: number }>;
  peut_voir_nominatif: boolean;
  contact_referent: ICfaFicheContactReferent | null;
}

export interface ICfaMembre {
  type: "utilisateur" | "invitation";
  id: string;
  civility: string | null;
  nom: string | null;
  prenom: string | null;
  telephone: string | null;
  email: string;
  fonction: string | null;
  role: "admin" | "member" | null;
  derniere_activite_at: Date | null;
  activation_at: Date | null;
  invitation_statut: "envoyee" | "expiree" | null;
}

export interface ICfaCollaborationStats {
  envoyes: number;
  contactes: number;
  acceptes: number;
  resultats: IDetailsDossiersTraitesV2;
  part_deja_connus: number;
  delai_moyen_jours: number | null;
  situations: ICollabSituations;
  objectifs: ICollaborationObjectifs & { total_dossiers: number };
  nps: ICfaNpsStats;
  mensuel: ICollaborationMensuelStats["mois"];
}

export const CFA_COLLAB_ML_SORT_BY = ["envoyees", "a_traiter", "traitees", "nom"] as const;
export type CfaCollabMlSortBy = (typeof CFA_COLLAB_ML_SORT_BY)[number];

export interface ICfaCollabMlRow {
  mission_locale_id: string;
  nom: string | null;
  code_postal: string | null;
  commune: string | null;
  utilise_service: boolean;
  envoyees: number;
  a_traiter: number;
  a_recontacter: number;
  traitees: number;
}

export interface ICfaCollabMlResponse {
  total: number;
  pagination: { page: number; limit: number; total_pages: number };
  data: ICfaCollabMlRow[];
}
