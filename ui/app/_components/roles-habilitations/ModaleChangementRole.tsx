"use client";

import { Alert } from "@codegouvfr/react-dsfr/Alert";
import type { createModal } from "@codegouvfr/react-dsfr/Modal";

type RoleOrganisation = "admin" | "member";

export const messageSuccesChangementRole = (role: RoleOrganisation) =>
  role === "admin" ? "L'utilisateur a été promu administrateur" : "L'utilisateur n'est plus administrateur";

interface ModaleChangementRoleProps {
  modale: ReturnType<typeof createModal>;
  nouveauRole: RoleOrganisation | null | undefined;
  email: string | undefined;
  libelleStructure: string;
  erreur: string | null;
  onEffacerErreur: () => void;
  onConfirmer: () => void;
}

export function ModaleChangementRole({
  modale,
  nouveauRole,
  email,
  libelleStructure,
  erreur,
  onEffacerErreur,
  onConfirmer,
}: ModaleChangementRoleProps) {
  return (
    <modale.Component
      title={nouveauRole === "admin" ? "Promouvoir administrateur" : "Retirer le rôle administrateur"}
      buttons={[
        { children: "Annuler", doClosesModal: true, priority: "secondary" },
        {
          children: "Confirmer",
          priority: "primary",
          doClosesModal: false,
          nativeButtonProps: { type: "button" },
          onClick: onConfirmer,
        },
      ]}
    >
      {erreur && (
        <Alert
          severity="error"
          title={erreur}
          description=""
          small
          closable
          onClose={onEffacerErreur}
          className="fr-mb-2w"
        />
      )}
      {nouveauRole === "admin"
        ? `Voulez-vous vraiment promouvoir ${email} en administrateur ? Cette personne pourra gérer les utilisateurs de ${libelleStructure}.`
        : `Voulez-vous vraiment retirer le rôle administrateur à ${email} ? Cette personne ne pourra plus gérer les utilisateurs.`}
    </modale.Component>
  );
}
