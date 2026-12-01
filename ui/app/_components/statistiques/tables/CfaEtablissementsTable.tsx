"use client";

import { Badge } from "@codegouvfr/react-dsfr/Badge";
import { Checkbox } from "@codegouvfr/react-dsfr/Checkbox";
import { Table } from "@codegouvfr/react-dsfr/Table";
import { format } from "date-fns/format";
import Link from "next/link";
import { useEffect, useState } from "react";
import type {
  CfaEligibilite,
  CfaEtablissementsSortBy,
  ICfaEtablissement,
} from "shared/models/data/nationalStats.model";

import { TableSkeleton } from "@/app/_components/common/Skeleton";

import { CFA_COMPTE_TBA_COLLAB_DEFINITION, CFA_ELIGIBLE_COLLAB_DEFINITION } from "../constants";
import { usePageForParams } from "../hooks/usePageForParams";
import { type CfaEtablissementsParams, useCfaEtablissements } from "../hooks/useStatsQueries";
import { StatsErrorHandler } from "../ui/StatsErrorHandler";
import { ficheCfaUrl } from "../utils";

import styles from "./CfaEtablissementsTable.module.css";
import { SortableTableHeader } from "./SortableTableHeader";
import { StatsTablePagination } from "./StatsTablePagination";
import { WebinairesAVenirEncart } from "./WebinairesAVenirEncart";

const COLUMNS: Array<{ column: CfaEtablissementsSortBy; label: string; centered?: boolean; tooltip?: string }> = [
  { column: "nom", label: "Raison sociale" },
  { column: "eligible", label: "Éligible collab", centered: true, tooltip: CFA_ELIGIBLE_COLLAB_DEFINITION },
  { column: "compte", label: "Compte TBA collab", centered: true, tooltip: CFA_COMPTE_TBA_COLLAB_DEFINITION },
  {
    column: "collaborations",
    label: "Collaborations",
    centered: true,
    tooltip: "Dossiers envoyés par le CFA aux Missions Locales, depuis le lancement de la collaboration.",
  },
  { column: "activite", label: "Dernière activité", centered: true },
];

const ELIGIBILITE_BADGES: Record<CfaEligibilite, { label: string; severity?: "success" | "warning" }> = {
  oui: { label: "Oui", severity: "success" },
  a_completer: { label: "À compléter", severity: "warning" },
  non: { label: "Non" },
};

function BadgeCell({ label, severity }: { label: string; severity?: "success" | "warning" }) {
  return (
    <div className={styles.centeredCell}>
      <Badge as="span" noIcon small severity={severity}>
        {label}
      </Badge>
    </div>
  );
}

const codePostalEtCommune = (adresse: ICfaEtablissement["adresse"]) =>
  [adresse?.code_postal, adresse?.commune].filter(Boolean).join(" ");

function Ville({ adresse }: { adresse: ICfaEtablissement["adresse"] }) {
  const ville = codePostalEtCommune(adresse) || adresse?.complete;
  return ville ? <span className={styles.meta}>{ville}</span> : null;
}

export function Localisation({ adresse }: { adresse: ICfaEtablissement["adresse"] }) {
  const ville = codePostalEtCommune(adresse);
  if (!adresse || (!ville && !adresse.complete)) return <span className={styles.emptyValue}>-</span>;
  const voie = ville && adresse.complete ? adresse.complete.replace(ville, "").trim() : null;
  return (
    <>
      {ville || adresse.complete}
      {voie && <span className={styles.voie}>{voie}</span>}
    </>
  );
}

/** Sélection de CFA à inviter : la colonne de cases n'existe que si elle est fournie. */
interface CfaEtablissementsSelection {
  ids: ReadonlySet<string>;
  onToggle: (id: string) => void;
}

interface CfaEtablissementsTableProps {
  params: CfaEtablissementsParams;
  selection?: CfaEtablissementsSelection;
  onSort: (column: CfaEtablissementsSortBy) => void;
  onTotalChange: (total: number) => void;
  hasActiveFilters: boolean;
}

export function CfaEtablissementsTable({
  params,
  selection,
  onSort,
  onTotalChange,
  hasActiveFilters,
}: CfaEtablissementsTableProps) {
  const [limit, setLimit] = useState(10);
  const [page, setPage] = usePageForParams(params);

  const { data, isLoading, isFetching, isPlaceholderData, error } = useCfaEtablissements({ ...params, page, limit });
  const rows = data?.data ?? [];
  const pagination = data?.pagination;

  useEffect(() => {
    if (pagination && !isPlaceholderData) onTotalChange(pagination.total);
  }, [pagination, isPlaceholderData, onTotalChange]);

  return (
    <div className={styles.tableContainer}>
      <StatsErrorHandler data={data} error={error} isLoading={isLoading}>
        {isLoading || (isFetching && isPlaceholderData) ? (
          <TableSkeleton rows={limit} />
        ) : rows.length === 0 ? (
          <p className={styles.emptyMessage}>
            {params.search
              ? `Aucun établissement trouvé pour "${params.search}"`
              : hasActiveFilters
                ? "Aucun établissement ne correspond à ces filtres."
                : params.liste
                  ? "Aucun CFA dans cette liste sur ce territoire."
                  : "Aucun établissement sur ce territoire."}
          </p>
        ) : (
          <>
            <div className={`${styles.table} ${selection ? styles.avecSelection : styles.sansSelection}`}>
              <Table
                headers={[
                  ...(selection
                    ? [
                        <span key="selection" className="fr-sr-only">
                          Sélection
                        </span>,
                      ]
                    : []),
                  ...COLUMNS.map(({ column, label, centered, tooltip }) => (
                    <SortableTableHeader
                      key={column}
                      column={column}
                      label={label}
                      currentSortColumn={params.sort_by}
                      sortDirection={params.sort_order}
                      onSort={onSort}
                      centered={centered}
                      tooltip={tooltip}
                    />
                  )),
                ]}
                data={rows.map((row) => [
                  ...(selection
                    ? [
                        <div key={`selection-${row.id}`} className={styles.caseLigne}>
                          <Checkbox
                            small
                            options={[
                              {
                                label: <span className="fr-sr-only">Sélectionner {row.nom ?? row.siret}</span>,
                                nativeInputProps: {
                                  checked: selection.ids.has(row.id),
                                  disabled: !row.selectionnable,
                                  onChange: () => selection.onToggle(row.id),
                                },
                              },
                            ]}
                          />
                        </div>,
                      ]
                    : []),
                  <div key={`nom-${row.id}`} className={styles.nameCell}>
                    <span className={styles.name}>{row.nom ?? "Raison sociale inconnue"}</span>
                    <span className={styles.meta}>
                      UAI : {row.uai ?? "—"} · SIRET : {row.siret}
                    </span>
                    <Ville adresse={row.adresse} />
                    <WebinairesAVenirEncart webinaires={row.webinaires_a_venir} />
                    <Link
                      href={ficheCfaUrl(row.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`Voir la fiche de ${row.nom ?? "ce CFA"} - ouvre une nouvelle fenêtre`}
                      className="fr-link fr-link--sm fr-link--icon-right fr-icon-external-link-line"
                    >
                      Voir la fiche
                    </Link>
                  </div>,
                  <BadgeCell key={`eligible-${row.id}`} {...ELIGIBILITE_BADGES[row.eligible_collab]} />,
                  <BadgeCell
                    key={`compte-${row.id}`}
                    label={row.compte_tba ? "Oui" : "Non"}
                    severity={row.compte_tba ? "success" : undefined}
                  />,
                  <div key={`collab-${row.id}`} className={styles.centeredCell}>
                    {row.nb_collaborations}
                  </div>,
                  <div
                    key={`activite-${row.id}`}
                    className={`${styles.centeredCell} ${row.derniere_activite ? "" : styles.emptyValue}`}
                  >
                    {row.derniere_activite ? `le ${format(new Date(row.derniere_activite), "dd/MM/yyyy")}` : "Aucune"}
                  </div>,
                ])}
              />
            </div>

            {pagination && (
              <StatsTablePagination
                page={page}
                totalPages={pagination.totalPages}
                onPageChange={setPage}
                limit={limit}
                onLimitChange={setLimit}
                label="établissements de formation"
              />
            )}
          </>
        )}
      </StatsErrorHandler>
    </div>
  );
}
