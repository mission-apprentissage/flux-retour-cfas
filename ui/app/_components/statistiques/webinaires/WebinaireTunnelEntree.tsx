"use client";

import dynamic from "next/dynamic";

// Le départ vient du stockage de session et le script DSFR modifie la modale avant l'hydratation : rendu côté client.
export const WebinaireTunnelEntree = dynamic(() => import("./WebinaireTunnel").then((mod) => mod.WebinaireTunnel), {
  ssr: false,
});
