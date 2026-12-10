"use client";

import { Pagination } from "@codegouvfr/react-dsfr/Pagination";

import cardStyles from "./CfaRuptureSegment.module.css";

interface CfaPaginationProps {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}

export function CfaPagination({ page, totalPages, onPageChange }: CfaPaginationProps) {
  return (
    <div className={cardStyles.paginationContainer}>
      <Pagination
        count={totalPages}
        defaultPage={page}
        getPageLinkProps={(pageNumber) => ({
          href: `#page-${pageNumber}`,
          onClick: (e: React.MouseEvent) => {
            e.preventDefault();
            onPageChange(pageNumber);
          },
        })}
        showFirstLast
      />
    </div>
  );
}
