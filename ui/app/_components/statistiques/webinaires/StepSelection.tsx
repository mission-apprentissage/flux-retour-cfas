"use client";

import Alert from "@codegouvfr/react-dsfr/Alert";
import { Button } from "@codegouvfr/react-dsfr/Button";
import { SearchBar } from "@codegouvfr/react-dsfr/SearchBar";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { WEBINAIRE_MODELES_DEFINITIONS, type WebinaireModele } from "shared/constants/webinaires";
import type { CfaEtablissementsSortBy } from "shared/models/data/nationalStats.model";
import { getRegionsFromOrganisation, type OrganisationWithRegions } from "shared/utils/organisationRegions";

import { useAuth } from "@/app/_context/UserContext";

import { OverviewCard } from "../cards/OverviewCard";
import { COLLABORATION_OPTIONS, NATURE_OPTIONS } from "../constants";
import { useSortableTable } from "../hooks/useSortableTable";
import {
  type CfaEtablissementsParams,
  fetchCfaSelectionnables,
  STATS_QUERY_CONFIG,
  type StatsScope,
  useCfaDejaInvites,
} from "../hooks/useStatsQueries";
import { CfaEtablissementsTable } from "../tables/CfaEtablissementsTable";
import { WebinairesAVenirEncart } from "../tables/WebinairesAVenirEncart";
import { CfaSelectionBar } from "../ui/CfaSelectionBar";
import { ChecklistFilter } from "../ui/ChecklistFilter";
import { fromChecklist, OUI_NON, toChecklist, withChoice } from "../ui/ouiNonFilter";

import { classerDejaInvites, libelleTerritoire, SELECTION_VIDE } from "./selection";
import styles from "./StepSelection.module.css";
import { useWebinaireTunnel } from "./WebinaireTunnelContext";
import { WebinaireTunnelLayout } from "./WebinaireTunnelLayout";

interface StepSelectionProps {
  /** Territoire d'où l'organisateur est parti ; vide pour la DREETS et la DDETS, que leur périmètre borne. */
  scope: StatsScope;
  modele: WebinaireModele;
  onAnnuler: () => void;
  onRetour: () => void;
  onContinuer: () => void;
}

const ignorerTotal = () => undefined;

const pluriel = (nombre: number, singulier: string, plurielTexte: string) => (nombre > 1 ? plurielTexte : singulier);

/** Étape 2 : les CFA à inviter, d'abord la liste suggérée par le modèle, que l'organisateur peut remplacer par la sienne. */
export function StepSelection({ scope, modele, onAnnuler, onRetour, onContinuer }: StepSelectionProps) {
  const { user } = useAuth();
  const { selection, modifierSelection } = useWebinaireTunnel();
  const mode = selection?.mode ?? "suggeree";
  const personnalisee = mode === "personnalisee";

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [natures, setNatures] = useState<string[]>([]);
  const [utilisateur, setUtilisateur] = useState<boolean | undefined>();
  const [collabActive, setCollabActive] = useState<boolean | undefined>();
  const [selectionEnCours, setSelectionEnCours] = useState(false);
  const [tentative, setTentative] = useState(false);
  const blocRef = useRef<HTMLDivElement>(null);
  const { sortColumn, sortDirection, handleSort } = useSortableTable<CfaEtablissementsSortBy>("activite", "desc", {
    columnDefaultDirections: { nom: "asc" },
  });

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const params = useMemo<CfaEtablissementsParams>(
    () => ({
      region: scope.region,
      departement: scope.departement,
      modele: personnalisee ? "sans_modele" : modele,
      search: personnalisee && search.length >= 2 ? search : undefined,
      natures: personnalisee ? natures : undefined,
      utilisateur: personnalisee ? utilisateur : undefined,
      collab_active: personnalisee ? collabActive : undefined,
      sort_by: sortColumn,
      sort_order: sortDirection,
    }),
    [scope, modele, personnalisee, search, natures, utilisateur, collabActive, sortColumn, sortDirection]
  );

  // La liste suggérée sert à la fois de sélection de départ et de retour arrière depuis la liste personnalisée.
  const suggeree = useQuery({
    queryKey: ["webinaires", "selection-suggeree", modele, scope] as const,
    queryFn: () =>
      fetchCfaSelectionnables({
        region: scope.region,
        departement: scope.departement,
        modele,
        sort_by: "nom",
        sort_order: "asc",
      }),
    ...STATS_QUERY_CONFIG,
  });
  useEffect(() => {
    if (!selection && suggeree.data) {
      modifierSelection({ mode: "suggeree", ids: new Set(suggeree.data), confirmes: new Set() });
    }
  }, [selection, suggeree.data, modifierSelection]);

  const courante = selection ?? { mode, ...SELECTION_VIDE };
  const { data: dejaInvitesData } = useCfaDejaInvites(scope);
  const { enAttente, confirmes } = useMemo(
    () => classerDejaInvites(dejaInvitesData?.data ?? [], courante),
    [dejaInvitesData, courante]
  );
  const concernes = [...enAttente, ...confirmes].sort((a, b) => (a.nom ?? "").localeCompare(b.nom ?? "", "fr"));

  const basculer = useCallback(
    (id: string) => {
      if (!selection) return;
      const ids = new Set(selection.ids);
      const confirmesSuivants = new Set(selection.confirmes);
      if (ids.delete(id)) confirmesSuivants.delete(id);
      else ids.add(id);
      modifierSelection({ ...selection, ids, confirmes: confirmesSuivants });
    },
    [selection, modifierSelection]
  );

  const confirmer = (id: string) => {
    if (selection) modifierSelection({ ...selection, confirmes: new Set(selection.confirmes).add(id) });
  };

  const basculerTout = async () => {
    if (!selection) return;
    if (selection.ids.size > 0) {
      modifierSelection({ ...selection, ids: new Set(), confirmes: new Set() });
      return;
    }
    setSelectionEnCours(true);
    try {
      modifierSelection({ ...selection, ids: new Set(await fetchCfaSelectionnables(params)), confirmes: new Set() });
    } finally {
      setSelectionEnCours(false);
    }
  };

  const valider = () => {
    setTentative(true);
    if (courante.ids.size === 0) return;
    if (enAttente.length > 0) {
      blocRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    onContinuer();
  };

  const organisation = user?.organisation as
    | (OrganisationWithRegions & { type: string; code_departement?: string })
    | undefined;
  const territoire = libelleTerritoire(
    {
      type: organisation?.type,
      regions: organisation ? getRegionsFromOrganisation(organisation) : [],
      codeDepartement: organisation?.code_departement,
    },
    scope
  );
  const { titre: titreModele, criteres } = WEBINAIRE_MODELES_DEFINITIONS[modele];
  const criteresAffiches = [...(personnalisee ? ["CFA éligibles à la collaboration"] : criteres), territoire];
  const nbSuggeres = suggeree.data?.length;
  const hasActiveFilters =
    personnalisee && (natures.length > 0 || utilisateur !== undefined || collabActive !== undefined);

  const erreur = !tentative
    ? null
    : courante.ids.size === 0
      ? "Sélectionnez au moins un CFA pour continuer."
      : enAttente.length > 0
        ? `Précisez ce que vous souhaitez faire pour ${pluriel(enAttente.length, "le CFA déjà invité", `les ${enAttente.length} CFA déjà invités`)} sur un webinaire.`
        : null;

  return (
    <WebinaireTunnelLayout
      etape={2}
      titre="Sélectionnez les CFA que vous souhaitez inviter"
      etapeSuivante="Personnalisation de l'invitation et envoi"
      onAnnuler={onAnnuler}
      onRetour={onRetour}
      alerte={erreur && <Alert severity="error" small description={erreur} />}
      pied={
        <>
          <Button size="large" onClick={valider}>
            Valider la liste et continuer
          </Button>
          {personnalisee ? (
            <button
              type="button"
              className={`fr-link ${styles.lien}`}
              onClick={() => {
                setTentative(false);
                modifierSelection(null);
              }}
            >
              Revenir à la liste suggérée
            </button>
          ) : (
            <button
              type="button"
              className={`fr-link ${styles.lien}`}
              disabled={!selection}
              onClick={() => {
                // La liste personnalisée repart de zéro : parmi des centaines de CFA paginés, une sélection reprise de
                // la liste suggérée serait comptée dans la barre sans être visible dans le tableau.
                setTentative(false);
                modifierSelection({ mode: "personnalisee", ids: new Set(), confirmes: new Set() });
              }}
            >
              Modifier et créer ma propre liste
            </button>
          )}
        </>
      }
      elargi={
        <OverviewCard title="Liste des établissements">
          <p className={styles.sousTitre}>
            Tous les établissements de cette liste sont éligibles à la collaboration sur le Tableau de bord
          </p>
          {personnalisee && (
            <>
              <SearchBar
                label="Rechercher un établissement"
                className={styles.recherche}
                allowEmptySearch
                onButtonClick={(text) => setSearch(text.trim())}
                renderInput={({ className, id, type }) => (
                  <input
                    className={className}
                    id={id}
                    type={type}
                    placeholder="Rechercher par nom d'établissement, UAI, SIRET, commune…"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                  />
                )}
              />
              <div className={styles.filtres}>
                <span className={styles.filtresLabel}>Filtrer</span>
                <ChecklistFilter
                  label="Nature"
                  options={NATURE_OPTIONS}
                  value={natures}
                  onChange={setNatures}
                  getDisplayText={(selected) =>
                    selected.length === 1
                      ? `Nature : ${NATURE_OPTIONS.find((o) => o.value === selected[0])?.label}`
                      : selected.length > 1
                        ? `${selected.length} natures`
                        : "Nature"
                  }
                />
                <ChecklistFilter
                  label="Utilisateur TBA ?"
                  options={OUI_NON}
                  value={toChecklist(utilisateur)}
                  onChange={(values) => setUtilisateur(fromChecklist(values))}
                  getDisplayText={withChoice("Utilisateur TBA", "Utilisateur TBA ?")}
                />
                <ChecklistFilter
                  label="Collaborations"
                  options={COLLABORATION_OPTIONS}
                  value={toChecklist(collabActive)}
                  onChange={(values) => setCollabActive(fromChecklist(values))}
                  getDisplayText={(selected) =>
                    selected.length === 1
                      ? `Collaborations : ${selected[0] === "oui" ? "Actives" : "Aucune"}`
                      : "Collaborations"
                  }
                />
              </div>
            </>
          )}
          <CfaSelectionBar
            nbSelectionnes={courante.ids.size}
            enChargement={selectionEnCours || !selection}
            onToggleTout={basculerTout}
          />
          {selection ? (
            <CfaEtablissementsTable
              params={params}
              selection={{ ids: selection.ids, onToggle: basculer }}
              onSort={handleSort}
              onTotalChange={ignorerTotal}
              hasActiveFilters={hasActiveFilters}
            />
          ) : (
            <p className={styles.chargement} aria-live="polite">
              Calcul de la liste suggérée…
            </p>
          )}
        </OverviewCard>
      }
    >
      <p className={styles.intro} aria-live="polite">
        {personnalisee ? (
          "Composez votre propre liste parmi les CFA éligibles à la collaboration sur votre territoire."
        ) : modele === "sans_modele" ? (
          <>
            Votre liste contient{" "}
            <span className={styles.accent}>
              {nbSuggeres === undefined ? "…" : `${nbSuggeres.toLocaleString("fr-FR")} CFA`}
            </span>{" "}
            : tous les CFA éligibles à la collaboration sur votre territoire.
          </>
        ) : (
          <>
            Notre liste suggérée contient{" "}
            <span className={styles.accent}>
              {nbSuggeres === undefined ? "…" : `${nbSuggeres.toLocaleString("fr-FR")} CFA`}
            </span>{" "}
            qui correspondent au modèle que vous avez choisi : <span className={styles.accent}>{titreModele}</span>
          </>
        )}
      </p>

      <div className={styles.criteres}>
        <span className={styles.criteresLabel}>Critères</span>
        <ul className={styles.puces}>
          {criteresAffiches.map((critere) => (
            <li key={critere} className={styles.puce}>
              {critere}
              <span className={`fr-icon-checkbox-circle-fill ${styles.coche}`} aria-hidden="true" />
            </li>
          ))}
        </ul>
      </div>

      {concernes.length > 0 && (
        <div className={styles.dejaInvites} ref={blocRef} role="group" aria-labelledby="deja-invites-titre">
          <h2 id="deja-invites-titre" className={styles.dejaInvitesTitre} aria-live="polite">
            <span className={`fr-icon-information-fill ${styles.iconeInfo}`} aria-hidden="true" />
            <span>
              {enAttente.length > 0
                ? `Dans cette liste ${concernes.length} ${pluriel(concernes.length, "CFA est déjà invité", "CFA sont déjà invités")} sur des webinaires programmés, que souhaitez-vous faire ?`
                : concernes.length > 1
                  ? `Les ${concernes.length} CFA déjà invités sur des webinaires programmés seront invités quand même.`
                  : "Le CFA déjà invité sur un webinaire programmé sera invité quand même."}
            </span>
          </h2>
          <ul className={styles.cartes}>
            {concernes.map((cfa) => {
              const confirme = selection?.confirmes.has(cfa.id) ?? false;
              const ville = [cfa.adresse?.code_postal, cfa.adresse?.commune].filter(Boolean).join(" ");
              return (
                <li key={cfa.id} className={styles.carte}>
                  <div className={styles.carteInfos}>
                    <span className={styles.carteNom}>{cfa.nom ?? "Raison sociale inconnue"}</span>
                    <span className={styles.carteMeta}>
                      UAI : {cfa.uai ?? "—"} · SIRET : {cfa.siret}
                    </span>
                    {ville && <span className={styles.carteMeta}>{ville}</span>}
                    <WebinairesAVenirEncart webinaires={cfa.webinaires_a_venir} ouvertParDefaut />
                  </div>
                  <div className={styles.carteActions}>
                    {!confirme && (
                      <Button size="small" onClick={() => confirmer(cfa.id)}>
                        Inviter quand même
                      </Button>
                    )}
                    <Button size="small" priority="secondary" onClick={() => basculer(cfa.id)}>
                      Ne pas inviter
                    </Button>
                    {confirme && <span className={styles.confirme}>Invité quand même</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </WebinaireTunnelLayout>
  );
}
