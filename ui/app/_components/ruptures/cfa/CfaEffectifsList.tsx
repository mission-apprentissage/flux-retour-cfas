"use client";

import { Button } from "@codegouvfr/react-dsfr/Button";
import Input from "@codegouvfr/react-dsfr/Input";

import { MultiSelectDropdown } from "@/app/_components/common/MultiSelectDropdown";
import { DsfrLink } from "@/app/_components/link/DsfrLink";
import type { ICfaEffectifsResponse } from "@/common/types/cfaRuptures";
import { COLLAB_STATUS_FILTER_LABELS } from "@/common/types/cfaRuptures";

import { CfaEffectifsHeader } from "./CfaEffectifsHeader";
import styles from "./CfaEffectifsList.module.css";
import filterStyles from "./CfaFilters.module.css";
import { CfaFiltresActifs, OPTIONS_STATUT_COLLAB, useFiltresCfa } from "./CfaFiltres";
import { CfaPagination } from "./CfaPagination";
import cardStyles from "./CfaRuptureSegment.module.css";
import { CfaTousEffectifsTable } from "./CfaTousEffectifsTable";
import { useSortablePagination } from "./hooks";

interface CfaEffectifsListProps {
  data: ICfaEffectifsResponse | null;
  isAllowedDeca: boolean;
  searchInput: string;
  /** Terme réellement appliqué aux résultats : le titre suivrait sinon la frappe en cours. */
  searchApplique: string;
  onSearchChange: (value: string) => void;
  sort: string;
  order: "asc" | "desc";
  collabStatusFilter?: string;
  formationFilter?: string;
  onParamsChange: (updates: Record<string, string | undefined>) => void;
}

export function CfaEffectifsList({
  data,
  isAllowedDeca,
  searchInput,
  searchApplique,
  onSearchChange,
  sort,
  order,
  collabStatusFilter,
  formationFilter,
  onParamsChange,
}: CfaEffectifsListProps) {
  const { collabStatuses, formations, formationOptions, filtrerStatuts, filtrerFormations } = useFiltresCfa({
    collabStatusFilter,
    formationFilter,
    formationsDisponibles: data?.filters.formations,
    page: "1",
    onParamsChange,
  });

  const rechercheActive = searchApplique.trim().length > 0;

  const { handleSort, handlePageChange } = useSortablePagination(sort, order, onParamsChange);

  return (
    <div>
      <CfaEffectifsHeader isAllowedDeca={isAllowedDeca} />

      <section className={styles.hero}>
        <h2 className={styles.heroTitle}>Un ou une jeune a besoin de l&apos;aide d&apos;une Mission Locale ?</h2>
        <div className={styles.heroSearch}>
          <Input
            label="Rechercher un jeune"
            hideLabel
            nativeInputProps={{
              placeholder: "Rechercher un jeune par son prénom ou son nom ici",
              type: "search",
              value: searchInput,
              onChange: (e) => onSearchChange(e.target.value),
            }}
            addon={
              <Button
                iconId={searchInput ? "fr-icon-close-line" : "fr-icon-search-line"}
                title={searchInput ? "Effacer la recherche" : "Rechercher"}
                onClick={searchInput ? () => onSearchChange("") : undefined}
              />
            }
          />
        </div>
        <p className={styles.heroNotice}>
          Veuillez noter que le Tableau de bord travaille avec les Missions Locales qui accompagnent uniquement les
          publics de 16 à 25 ans.
        </p>
        <DsfrLink href="/cfa/a-propos#pourquoi-collaborer" className={styles.heroLink}>
          Pourquoi collaborer avec les Missions Locales ?
        </DsfrLink>
      </section>

      {!rechercheActive && (
        <div className={filterStyles.filtersSection}>
          <div className={`${filterStyles.filtersRow} ${styles.filtersRow}`}>
            <span className={filterStyles.filterLabel}>Filtrer</span>

            <div className={styles.filterField}>
              <MultiSelectDropdown
                options={formationOptions}
                value={formations}
                onChange={filtrerFormations}
                placeholder="Toutes les formations"
              />
            </div>

            <div className={styles.filterField}>
              <MultiSelectDropdown
                options={OPTIONS_STATUT_COLLAB}
                value={collabStatuses}
                onChange={filtrerStatuts}
                placeholder="Statut de la collaboration avec la ML"
              />
            </div>
          </div>

          <CfaFiltresActifs
            collabStatuses={collabStatuses}
            formations={formations}
            libellesStatut={COLLAB_STATUS_FILTER_LABELS}
            page="1"
            onParamsChange={onParamsChange}
          />
        </div>
      )}

      {data && (
        <section className={cardStyles.card}>
          <div className={cardStyles.cardHeader}>
            {rechercheActive ? (
              <div>
                <p className={styles.resultatsLabel}>Résultat(s) pour votre recherche</p>
                <h2 className={cardStyles.cardTitle}>&ldquo;{searchApplique}&rdquo;</h2>
              </div>
            ) : (
              <h2 className={cardStyles.cardTitle}>Tous les effectifs</h2>
            )}
            <span className={cardStyles.cardCount}>
              {rechercheActive
                ? `${data.pagination.total} résultat${data.pagination.total !== 1 ? "s" : ""}`
                : `${data.pagination.total} effectif${data.pagination.total !== 1 ? "s" : ""}`}
            </span>
          </div>

          <CfaTousEffectifsTable effectifs={data.effectifs} sort={sort} order={order} onSort={handleSort} />

          {data.pagination.totalPages > 1 && (
            <CfaPagination
              key={data.pagination.page}
              page={data.pagination.page}
              totalPages={data.pagination.totalPages}
              onPageChange={handlePageChange}
            />
          )}
        </section>
      )}
    </div>
  );
}
