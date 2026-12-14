"use client";

import { Alert } from "@codegouvfr/react-dsfr/Alert";
import { Button } from "@codegouvfr/react-dsfr/Button";
import { useEffect } from "react";

import { estRessourceIntrouvable, reportBoundaryError } from "@/common/reportError";

export default function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => {
    reportBoundaryError(error, "cfa-detail");
  }, [error]);

  if (estRessourceIntrouvable(error)) {
    return (
      <div className="fr-container fr-py-4w">
        <Alert
          severity="info"
          title="Dossier introuvable"
          description="Ce dossier n'existe plus ou n'est plus accessible depuis votre établissement."
        />
        <Button priority="secondary" className="fr-mt-2w" linkProps={{ href: "/cfa" }}>
          Retour à la liste
        </Button>
      </div>
    );
  }

  return (
    <div className="fr-container fr-py-4w">
      <Alert
        severity="error"
        title="Une erreur est survenue"
        description="Impossible de traiter votre demande pour le moment."
      />
      <Button priority="secondary" className="fr-mt-2w" onClick={reset}>
        Réessayer
      </Button>
    </div>
  );
}
