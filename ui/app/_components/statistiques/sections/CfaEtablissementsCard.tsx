"use client";

import Alert from "@codegouvfr/react-dsfr/Alert";
import { Button } from "@codegouvfr/react-dsfr/Button";
import { SearchBar } from "@codegouvfr/react-dsfr/SearchBar";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CfaEtablissementsSortBy, CfaListe } from "shared/models/data/nationalStats.model";

import { OverviewCard } from "../cards/OverviewCard";
import { useCfaEtablissementsExport } from "../hooks/useCfaEtablissementsExport";
import { useCfaTableFilters } from "../hooks/useCfaTableFilters";
import { useSortableTable } from "../hooks/useSortableTable";
import { useStatsFilters } from "../hooks/useStatsFilters";
import type { CfaEtablissementsParams } from "../hooks/useStatsQueries";
import { CfaEtablissementsTable } from "../tables/CfaEtablissementsTable";
import { ChecklistFilter } from "../ui/ChecklistFilter";
import { fromChecklist, OUI_NON, toChecklist, withChoice } from "../ui/ouiNonFilter";
import { TerritoireFilter, useSelectedDepartements } from "../ui/TerritoireFilter";

import styles from "./SuiviTraitementMLCard.module.css";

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
      <CfaEtablissementsTable
        params={params}
        onSort={handleSort}
        onTotalChange={setTotal}
        hasActiveFilters={hasActiveFilters}
      />
    </OverviewCard>
  );
}
