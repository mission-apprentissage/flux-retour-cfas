"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { WebinaireModele } from "shared/constants/webinaires";
import type { IWebinaireVisio } from "shared/models/data/nationalStats.model";

import { _post } from "@/common/httpClient";

import { INDICATEURS_ML_BASE } from "../hooks/statsRoutes";

import {
  DEPART_VIDE,
  type DepartTunnelWebinaire,
  effacerDepartTunnelWebinaire,
  lireDepartTunnelWebinaire,
  modeleDepuisListe,
} from "./depart";
import { INFOS_VIDES, type InfosWebinaire } from "./infos";
import type { SelectionWebinaire } from "./selection";
import { type EtatVisio, etatDepuisReponse, VISIO_EN_COURS, VISIO_INACTIF } from "./visio";

interface WebinaireTunnelValeur {
  depart: DepartTunnelWebinaire;
  modele: WebinaireModele | null;
  choisirModele: (modele: WebinaireModele) => void;
  infos: InfosWebinaire;
  modifierInfos: (modifications: Partial<InfosWebinaire>) => void;
  /** Titre saisi par l'organisateur ; `null` tant qu'il n'y a pas touché, le titre suit alors le modèle choisi. */
  titreSaisi: string | null;
  saisirTitre: (titre: string) => void;
  /** Objet et message saisis par l'organisateur ; `null` tant qu'il n'y a pas touché, le texte suit alors le modèle. */
  objetSaisi: string | null;
  saisirObjet: (objet: string) => void;
  messageSaisi: string | null;
  saisirMessage: (message: string) => void;
  /** CFA choisis ; `null` tant que l'étape de sélection n'a pas chargé la liste suggérée du modèle. */
  selection: SelectionWebinaire | null;
  modifierSelection: (selection: SelectionWebinaire | null) => void;
  visio: EtatVisio;
  /** Crée la salle Visio et préremplit le lien. Une seule fois par tunnel ; `relancer` permet de réessayer après un échec. */
  demanderSalleVisio: (options?: { relancer?: boolean }) => void;
}

const WebinaireTunnelContext = createContext<WebinaireTunnelValeur | null>(null);

/**
 * État du tunnel, gardé en mémoire : rien n'est enregistré côté serveur. Le départ (CFA sélectionnés, liste
 * d'origine) vient du stockage de session, effacé dès l'ouverture pour ne pas resservir à un autre tunnel.
 */
export function WebinaireTunnelProvider({ children }: { children: ReactNode }) {
  const [depart] = useState(() => lireDepartTunnelWebinaire() ?? DEPART_VIDE);
  const [modele, setModele] = useState<WebinaireModele | null>(() => modeleDepuisListe(depart.liste));
  // Des CFA cochés avant l'ouverture forment d'emblée une liste personnalisée ; sinon la liste suggérée sera chargée.
  const [selection, modifierSelection] = useState<SelectionWebinaire | null>(() =>
    depart.ids.length > 0 ? { mode: "personnalisee", ids: new Set(depart.ids), confirmes: new Set() } : null
  );
  // Changer de modèle recalcule la liste suggérée : la sélection en cours n'a plus de sens.
  const choisirModele = useCallback(
    (nouveau: WebinaireModele) => {
      if (nouveau !== modele) modifierSelection(null);
      setModele(nouveau);
    },
    [modele]
  );
  const [infos, setInfos] = useState<InfosWebinaire>(INFOS_VIDES);
  const [titreSaisi, saisirTitre] = useState<string | null>(null);
  const [objetSaisi, saisirObjet] = useState<string | null>(null);
  const [messageSaisi, saisirMessage] = useState<string | null>(null);
  const modifierInfos = useCallback(
    (modifications: Partial<InfosWebinaire>) => setInfos((courantes) => ({ ...courantes, ...modifications })),
    []
  );

  const [visio, setVisio] = useState<EtatVisio>(VISIO_INACTIF);
  // Une référence plutôt qu'un état : en développement, les effets s'exécutent deux fois avant le premier rendu.
  const salleDemandee = useRef(false);
  const demanderSalleVisio = useCallback(async ({ relancer = false }: { relancer?: boolean } = {}) => {
    if (salleDemandee.current && !relancer) return;
    salleDemandee.current = true;
    setVisio(VISIO_EN_COURS);
    try {
      const reponse = await _post<undefined, IWebinaireVisio>(`${INDICATEURS_ML_BASE}/webinaires/visio`);
      setVisio(etatDepuisReponse(reponse));
      // Le lien généré ne remplace jamais ce que l'organisateur a déjà saisi pendant l'attente.
      if (reponse.lien)
        setInfos((courantes) => (courantes.lienVisio ? courantes : { ...courantes, lienVisio: reponse.lien! }));
    } catch {
      setVisio(etatDepuisReponse({ lien: null, room_id: null, raison: "indisponible" }));
    }
  }, []);

  useEffect(() => effacerDepartTunnelWebinaire(), []);

  return (
    <WebinaireTunnelContext.Provider
      value={{
        depart,
        modele,
        choisirModele,
        infos,
        modifierInfos,
        titreSaisi,
        saisirTitre,
        objetSaisi,
        saisirObjet,
        messageSaisi,
        saisirMessage,
        selection,
        modifierSelection,
        visio,
        demanderSalleVisio,
      }}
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
