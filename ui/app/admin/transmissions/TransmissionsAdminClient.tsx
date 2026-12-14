"use client";

import { Alert } from "@codegouvfr/react-dsfr/Alert";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { TableSkeleton } from "@/app/_components/suspense/LoadingSkeletons";
import {
  ligneTransmissionParJour,
  TRANSMISSIONS_COLUMNS,
  TransmissionDay,
  TransmissionsByDayResponse,
} from "@/app/_components/transmissions/transmissionsParJour";
import { PAGES } from "@/app/_utils/routes.utils";
import { AdminPageHeader } from "@/app/admin/_components/AdminPageHeader";
import { AdminTable } from "@/app/admin/_components/AdminTable";
import { _get, HTTPError } from "@/common/httpClient";

function toTableRow(transmission: TransmissionDay) {
  return ligneTransmissionParJour(
    transmission,
    PAGES.dynamic.adminTransmissionsJour({ date: transmission.day }).getPath(),
    (nombre) => Number(nombre).toLocaleString("fr-FR")
  );
}

export default function TransmissionsAdminClient() {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const { data, error, isLoading } = useQuery<TransmissionsByDayResponse, HTTPError>({
    queryKey: ["admin", "transmissions", page, limit],
    queryFn: ({ signal }) => _get("/api/v1/admin/transmissions", { params: { page, limit }, signal }),
  });

  const total = data?.pagination?.total;

  return (
    <>
      <AdminPageHeader
        title="Toutes les transmissions"
        intro={
          total !== undefined
            ? `${total} journée${total > 1 ? "s" : ""} de transmission — état des données transmises ou non, jour par jour, par organisme.`
            : "État des données transmises ou non, jour par jour, par organisme."
        }
      />

      {error ? (
        <Alert
          severity="error"
          title="Impossible de charger les transmissions"
          description="Une erreur est survenue lors du chargement des rapports de transmission. Veuillez réessayer ultérieurement."
        />
      ) : isLoading ? (
        <TableSkeleton />
      ) : (
        <AdminTable
          data={(data?.data ?? []).map(toTableRow)}
          columns={TRANSMISSIONS_COLUMNS}
          tableLabel="Transmissions par jour"
          pagination={data?.pagination ?? null}
          onPageChange={setPage}
          onPageSizeChange={setLimit}
          pageSize={limit}
          emptyMessage="Aucune transmission à afficher"
        />
      )}
    </>
  );
}
