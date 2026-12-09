"use client";

import NextError from "next/error";
import { useEffect } from "react";

import { rechargerSiChunkIntrouvable } from "@/common/rechargementChunk";
import { reportBoundaryError } from "@/common/reportError";

import { defaultColorScheme } from "./_dsfr-setup/default-color-scheme";

function sessionStorageSiDisponible(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    const recharge = rechargerSiChunkIntrouvable(error, {
      stockage: sessionStorageSiDisponible(),
      recharger: () => window.location.reload(),
    });
    if (!recharge) {
      reportBoundaryError(error, "global");
    }
  }, [error]);

  return (
    // Sans data-fr-theme, react-dsfr lève « Wrong assertion encountered » quand ce <html> remplace celui du layout.
    <html lang="fr" data-fr-scheme={defaultColorScheme} data-fr-theme={defaultColorScheme}>
      <body>
        {/* This is the default Next.js error component but it doesn't allow omitting the statusCode property yet. */}
        <NextError statusCode={500} />
      </body>
    </html>
  );
}
