"use client";

import Alert from "@codegouvfr/react-dsfr/Alert";
import { Button } from "@codegouvfr/react-dsfr/Button";
import { SearchBar } from "@codegouvfr/react-dsfr/SearchBar";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CfaEtablissementsSortBy, CfaListe } from "shared/models/data/nationalStats.model";

import { useAuth } from "@/app/_context/UserContext";
import { peutOrganiserWebinaire } from "@/app/suivi-des-indicateurs/access";

import { OverviewCard } from "../cards/OverviewCard";
import { useCfaEtablissementsExport } from "../hooks/useCfaEtablissementsExport";
import { useCfaTableFilters } from "../hooks/useCfaTableFilters";
import { useSortableTable } from "../hooks/useSortableTable";
import { buildStatsFiltersQuery, useStatsFilters } from "../hooks/useStatsFilters";
import {
  type CfaEtablissementsParams,
  fetchCfaSelectionnables,
  useWebinairesAVenirCount,
} from "../hooks/useStatsQueries";
import { CfaEtablissementsTable } from "../tables/CfaEtablissementsTable";
import barreStyles from "../ui/CfaSelectionBar.module.css";
import { ChecklistFilter } from "../ui/ChecklistFilter";
import { fromChecklist, OUI_NON, toChecklist, withChoice } from "../ui/ouiNonFilter";
import { TerritoireFilter, useSelectedDepartements } from "../ui/TerritoireFilter";
import { ouvrirTunnelWebinaire } from "../webinaires/depart";

import styles from "./SuiviTraitementMLCard.module.css";

// Le script DSFR modifie les cases à cocher avant l'hydratation : la barre n'est rendue que côté client.
const CfaSelectionBar = dynamic(
  () => import("../ui/CfaSelectionBar").then((mod) => ({ default: mod.CfaSelectionBar })),
  {
    loading: () => <div className={barreStyles.reserve} />,
    ssr: false,
  }
);

const NATURE_OPTIONS = [
  { value: "responsable", label: "Responsable" },
  { value: "formateur", label: "Formateur" },
  { value: "responsable_formateur", label: "Responsable formateur" },
  { value: "lieu_formation", label: "Lieu de formation" },
  { value: "inconnue", label: "Inconnue" },
];

const COLLABORATION_OPTIONS = [
  { value: "oui", label: "Actives" },
  { value: "non", label: "Aucune" },
];

/** Sans `liste`, tous les établissements du territoire ; avec, les CFA de cette liste de déploiement. */
export function CfaEtablissementsCard({ liste }: { liste?: CfaListe }) {
  const { region, departement } = useStatsFilters();
  const { filters, setDepartements, setNatures, setUtilisateur, setQualiopi, setCollabActive } = useCfaTableFilters();
  const selectedDepartements = useSelectedDepartements(filters.departements);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [total, setTotal] = useState<number>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const peutAgir = peutOrganiserWebinaire(user ?? null);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [selectionEnCours, setSelectionEnCours] = useState(false);
  const { sortColumn, sortDirection, handleSort } = useSortableTable<CfaEtablissementsSortBy>("activite", "desc", {
    columnDefaultDirections: { nom: "asc" },
  });

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const previousRegion = useRef(region);
  useEffect(() => {
    if (previousRegion.current === region) return;
    previousRegion.current = region;
    if (filters.departements) setDepartements([]);
  }, [region, filters.departements, setDepartements]);

  const params = useMemo<CfaEtablissementsParams>(
    () => ({
      region,
      departements: departement ? [departement] : selectedDepartements.length ? selectedDepartements : undefined,
      search: search.length >= 2 ? search : undefined,
      natures: filters.natures,
      utilisateur: liste ? undefined : filters.utilisateur,
      qualiopi: liste ? undefined : filters.qualiopi,
      collab_active: liste ? undefined : filters.collabActive,
      liste,
      sort_by: sortColumn,
      sort_order: sortDirection,
    }),
    [region, departement, selectedDepartements, search, filters, liste, sortColumn, sortDirection]
  );
  const { exportData, isExporting, error: exportError, clearError } = useCfaEtablissementsExport(params);

  // La sélection suit les filtres : dès qu'ils (ou la recherche) changent, elle est vidée. Le tri et la page la conservent.
  const filtresKey = JSON.stringify([
    region,
    departement,
    selectedDepartements,
    search,
    filters.natures,
    filters.utilisateur,
    filters.qualiopi,
    filters.collabActive,
    liste,
  ]);
  const filtresKeyRef = useRef(filtresKey);
  filtresKeyRef.current = filtresKey;
  useEffect(() => setSelectedIds(new Set()), [filtresKey]);

  const basculerSelection = useCallback((id: string) => {
    setSelectedIds((courante) => {
      const suivante = new Set(courante);
      if (!suivante.delete(id)) suivante.add(id);
      return suivante;
    });
  }, []);

  const basculerTout = async () => {
    if (selectedIds.size > 0) {
      setSelectedIds(new Set());
      return;
    }
    const cle = filtresKey;
    setSelectionEnCours(true);
    try {
      const ids = await fetchCfaSelectionnables(params);
      if (cle === filtresKeyRef.current) setSelectedIds(new Set(ids));
    } finally {
      setSelectionEnCours(false);
    }
  };

  const { scope } = useStatsFilters();
  const { data: webinairesAVenir } = useWebinairesAVenirCount(scope, peutAgir);

  const hasActiveFilters =
    selectedDepartements.length > 0 ||
    !!filters.natures?.length ||
    (!liste &&
      (filters.utilisateur !== undefined || filters.qualiopi !== undefined || filters.collabActive !== undefined));

  return (
    <OverviewCard
      title={liste ? "Liste des établissements" : "Tous les établissements de formation du territoire"}
      actions={
        <>
          {total !== undefined && <span className={styles.count}>{total.toLocaleString("fr-FR")} CFA</span>}
          <Button
            iconId="fr-icon-download-line"
            iconPosition="right"
            priority="secondary"
            onClick={exportData}
            disabled={isExporting}
          >
            {isExporting ? "Export en cours..." : "Exporter toutes les données"}
          </Button>
        </>
      }
    >
      {exportError && (
        <Alert severity="error" title="Erreur" description={exportError} closable onClose={clearError} small />
      )}
      <SearchBar
        label="Rechercher un établissement"
        className={styles.searchLarge}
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
      <div className={styles.filters}>
        <span className={styles.filtersLabel}>Filtrer</span>
        <TerritoireFilter departements={filters.departements} onChange={setDepartements} />
        <ChecklistFilter
          label="Nature"
          options={NATURE_OPTIONS}
          value={filters.natures ?? []}
          onChange={setNatures}
          getDisplayText={(selected) =>
            selected.length === 1
              ? `Nature : ${NATURE_OPTIONS.find((o) => o.value === selected[0])?.label}`
              : selected.length > 1
                ? `${selected.length} natures`
                : "Nature"
          }
        />
        {!liste && (
          <>
            <ChecklistFilter
              label="Utilisateur TBA ?"
              options={OUI_NON}
              value={toChecklist(filters.utilisateur)}
              onChange={(values) => setUtilisateur(fromChecklist(values))}
              getDisplayText={withChoice("Utilisateur TBA", "Utilisateur TBA ?")}
            />
            <ChecklistFilter
              label="Certification Qualiopi"
              options={OUI_NON}
              value={toChecklist(filters.qualiopi)}
              onChange={(values) => setQualiopi(fromChecklist(values))}
              getDisplayText={withChoice("Qualiopi", "Certification Qualiopi")}
            />
            <ChecklistFilter
              label="Collaborations"
              options={COLLABORATION_OPTIONS}
              value={toChecklist(filters.collabActive)}
              onChange={(values) => setCollabActive(fromChecklist(values))}
              getDisplayText={(selected) =>
                selected.length === 1
                  ? `Collaborations : ${selected[0] === "oui" ? "Actives" : "Aucune"}`
                  : "Collaborations"
              }
            />
          </>
        )}
      </div>
      {peutAgir && (
        <CfaSelectionBar
          nbSelectionnes={selectedIds.size}
          enChargement={selectionEnCours}
          onToggleTout={basculerTout}
          nbWebinairesAVenir={webinairesAVenir?.count}
          onOrganiser={() =>
            ouvrirTunnelWebinaire(router, {
              ids: [...selectedIds],
              liste,
              query: buildStatsFiltersQuery(searchParams),
            })
          }
        />
      )}
      <CfaEtablissementsTable
        params={params}
        selection={peutAgir ? { ids: selectedIds, onToggle: basculerSelection } : undefined}
        onSort={handleSort}
        onTotalChange={setTotal}
        hasActiveFilters={hasActiveFilters}
      />
    </OverviewCard>
  );
}
