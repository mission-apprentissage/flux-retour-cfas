"use client";

import { createModal } from "@codegouvfr/react-dsfr/Modal";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";

const modaleSortie = createModal({ id: "webinaire-tunnel-sortie", isOpenedByDefault: false });

/**
 * Garde de sortie du tunnel : tant qu'il est ouvert, quitter (lien de l'en-tête, rechargement, fermeture) demande
 * confirmation, car rien n'est enregistré. `demanderSortie` sert au bouton « Annuler et quitter ».
 */
export function useSortieTunnel() {
  const router = useRouter();
  const actionEnAttente = useRef<(() => void) | null>(null);
  // Vrai pendant un départ déjà confirmé : le prompt natif ne doit pas s'afficher par-dessus notre modale.
  const departConfirme = useRef(false);

  useEffect(() => {
    const avantDecharger = (event: BeforeUnloadEvent) => {
      if (departConfirme.current) return;
      event.preventDefault();
      event.returnValue = "";
    };

    const surClic = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
      const lien = (event.target as HTMLElement | null)?.closest("a");
      const href = lien?.getAttribute("href");
      if (!lien || !href || lien.target === "_blank" || /^(mailto:|tel:|#)/.test(href)) return;

      const url = new URL(lien.href, window.location.origin);
      if (url.origin !== window.location.origin) return;
      // Rester sur la même page (changement d'étape compris, il passe par le routeur) n'est pas une sortie.
      if (url.pathname === window.location.pathname) return;

      event.preventDefault();
      actionEnAttente.current = () => router.push(url.pathname + url.search);
      modaleSortie.open();
    };

    window.addEventListener("beforeunload", avantDecharger);
    document.addEventListener("click", surClic, true);
    return () => {
      window.removeEventListener("beforeunload", avantDecharger);
      document.removeEventListener("click", surClic, true);
    };
  }, [router]);

  const demanderSortie = useCallback((action: () => void) => {
    actionEnAttente.current = action;
    modaleSortie.open();
  }, []);

  const modale = (
    <modaleSortie.Component
      title="Quitter l'organisation du webinaire ?"
      buttons={[
        {
          children: "Continuer l'organisation",
          priority: "secondary" as const,
          doClosesModal: true,
          onClick: () => {
            actionEnAttente.current = null;
          },
        },
        {
          children: "Quitter",
          priority: "primary" as const,
          doClosesModal: false,
          onClick: () => {
            departConfirme.current = true;
            modaleSortie.close();
            const action = actionEnAttente.current;
            actionEnAttente.current = null;
            action?.();
          },
        },
      ]}
    >
      <p>Ce que vous avez choisi pour ce webinaire ne sera pas conservé. Vous pourrez recommencer à tout moment.</p>
    </modaleSortie.Component>
  );

  return { demanderSortie, modale };
}
