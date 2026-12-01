"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import type { WebinaireModele } from "shared/constants/webinaires";

import {
  DEPART_VIDE,
  type DepartTunnelWebinaire,
  effacerDepartTunnelWebinaire,
  lireDepartTunnelWebinaire,
  modeleDepuisListe,
} from "./depart";
import { INFOS_VIDES, type InfosWebinaire } from "./infos";

interface WebinaireTunnelValeur {
  depart: DepartTunnelWebinaire;
  modele: WebinaireModele | null;
  choisirModele: (modele: WebinaireModele) => void;
  infos: InfosWebinaire;
  modifierInfos: (modifications: Partial<InfosWebinaire>) => void;
  /** Titre saisi par l'organisateur ; `null` tant qu'il n'y a pas touché, le titre suit alors le modèle choisi. */
  titreSaisi: string | null;
  saisirTitre: (titre: string) => void;
}

const WebinaireTunnelContext = createContext<WebinaireTunnelValeur | null>(null);

/**
 * État du tunnel, gardé en mémoire : rien n'est enregistré côté serveur. Le départ (CFA sélectionnés, liste
 * d'origine) vient du stockage de session, effacé dès l'ouverture pour ne pas resservir à un autre tunnel.
 */
export function WebinaireTunnelProvider({ children }: { children: ReactNode }) {
  const [depart] = useState(() => lireDepartTunnelWebinaire() ?? DEPART_VIDE);
  const [modele, choisirModele] = useState<WebinaireModele | null>(() => modeleDepuisListe(depart.liste));
  const [infos, setInfos] = useState<InfosWebinaire>(INFOS_VIDES);
  const [titreSaisi, saisirTitre] = useState<string | null>(null);
  const modifierInfos = useCallback(
    (modifications: Partial<InfosWebinaire>) => setInfos((courantes) => ({ ...courantes, ...modifications })),
    []
  );

  useEffect(() => effacerDepartTunnelWebinaire(), []);

  return (
    <WebinaireTunnelContext.Provider
      value={{ depart, modele, choisirModele, infos, modifierInfos, titreSaisi, saisirTitre }}
    >
      {children}
    </WebinaireTunnelContext.Provider>
  );
}

export function useWebinaireTunnel() {
  const valeur = useContext(WebinaireTunnelContext);
  if (!valeur) throw new Error("useWebinaireTunnel doit être utilisé dans un WebinaireTunnelProvider");
  return valeur;
}
