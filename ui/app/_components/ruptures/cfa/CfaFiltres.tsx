"use client";

import { Tag } from "@codegouvfr/react-dsfr/Tag";
import { useMemo } from "react";

import type { CfaCollaborationStatus } from "@/common/types/cfaRuptures";
import { COLLAB_STATUS_FILTER_LABELS, COLLAB_STATUS_FILTER_OPTIONS } from "@/common/types/cfaRuptures";

import filterStyles from "./CfaFilters.module.css";
import { highlightHorsCollab } from "./collabFilterLabel";

type ParamsUpdater = (updates: Record<string, string | undefined>) => void;

export const OPTIONS_STATUT_COLLAB = COLLAB_STATUS_FILTER_OPTIONS.map((value) => ({
  value,
  label: COLLAB_STATUS_FILTER_LABELS[value],
  labelNode: highlightHorsCollab(COLLAB_STATUS_FILTER_LABELS[value]),
}));

const decouperFiltre = (filtre?: string) => (filtre ? filtre.split(",").filter(Boolean) : []);

export function useFiltresCfa({
  collabStatusFilter,
  formationFilter,
  formationsDisponibles,
  page,
  onParamsChange,
}: {
  collabStatusFilter?: string;
  formationFilter?: string;
  formationsDisponibles?: string[];
  page: string | undefined;
  onParamsChange: ParamsUpdater;
}) {
  const collabStatuses = useMemo(() => decouperFiltre(collabStatusFilter), [collabStatusFilter]);
  const formations = useMemo(() => decouperFiltre(formationFilter), [formationFilter]);
  const formationOptions = useMemo(
    () => (formationsDisponibles ?? []).map((f) => ({ value: f, label: f })),
    [formationsDisponibles]
  );

  const filtrerStatuts = (v: string[]) =>
    onParamsChange({ collab_status: v.length > 0 ? v.join(",") : undefined, page });
  const filtrerFormations = (v: string[]) =>
    onParamsChange({ formation: v.length > 0 ? v.join(",") : undefined, page });

  return { collabStatuses, formations, formationOptions, filtrerStatuts, filtrerFormations };
}

interface CfaFiltresActifsProps {
  collabStatuses: string[];
  formations: string[];
  libellesStatut: Partial<Record<CfaCollaborationStatus, string>>;
  page: string | undefined;
  onParamsChange: ParamsUpdater;
}

export function CfaFiltresActifs({
  collabStatuses,
  formations,
  libellesStatut,
  page,
  onParamsChange,
}: CfaFiltresActifsProps) {
  if (collabStatuses.length === 0 && formations.length === 0) return null;

  return (
    <div className={filterStyles.tagsRow}>
      {collabStatuses.map((status) => (
        <Tag
          key={status}
          pressed
          nativeButtonProps={{
            onClick: () =>
              onParamsChange({
                collab_status: collabStatuses.filter((s) => s !== status).join(",") || undefined,
                page,
              }),
          }}
        >
          {libellesStatut[status as CfaCollaborationStatus] ?? status}
        </Tag>
      ))}
      {formations.map((f) => (
        <Tag
          key={f}
          pressed
          nativeButtonProps={{
            onClick: () =>
              onParamsChange({
                formation: formations.filter((v) => v !== f).join(",") || undefined,
                page,
              }),
          }}
        >
          {f}
        </Tag>
      ))}
      <button
        type="button"
        className={filterStyles.resetButton}
        onClick={() => onParamsChange({ collab_status: undefined, formation: undefined, page })}
      >
        Réinitialiser les filtres
      </button>
    </div>
  );
}
