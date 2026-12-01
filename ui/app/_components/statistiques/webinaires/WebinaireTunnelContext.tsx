"use client";

import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import type { WebinaireModele } from "shared/constants/webinaires";

import {
  DEPART_VIDE,
  type DepartTunnelWebinaire,
  effacerDepartTunnelWebinaire,
  lireDepartTunnelWebinaire,
  modeleDepuisListe,
} from "./depart";

interface WebinaireTunnelValeur {
  depart: DepartTunnelWebinaire;
  modele: WebinaireModele | null;
  choisirModele: (modele: WebinaireModele) => void;
}

const WebinaireTunnelContext = createContext<WebinaireTunnelValeur | null>(null);

/**
 * État du tunnel, gardé en mémoire : rien n'est enregistré côté serveur. Le départ (CFA sélectionnés, liste
 * d'origine) vient du stockage de session, effacé dès l'ouverture pour ne pas resservir à un autre tunnel.
 */
export function WebinaireTunnelProvider({ children }: { children: ReactNode }) {
  const [depart] = useState(() => lireDepartTunnelWebinaire() ?? DEPART_VIDE);
  const [modele, choisirModele] = useState<WebinaireModele | null>(() => modeleDepuisListe(depart.liste));

  useEffect(() => effacerDepartTunnelWebinaire(), []);

  return (
    <WebinaireTunnelContext.Provider value={{ depart, modele, choisirModele }}>
      {children}
    </WebinaireTunnelContext.Provider>
  );
}

export function useWebinaireTunnel() {
  const valeur = useContext(WebinaireTunnelContext);
  if (!valeur) throw new Error("useWebinaireTunnel doit être utilisé dans un WebinaireTunnelProvider");
  return valeur;
}
