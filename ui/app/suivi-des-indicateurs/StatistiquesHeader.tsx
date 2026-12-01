"use client";

import { usePathname } from "next/navigation";

import { ConnectedHeader } from "@/app/_components/ConnectedHeader";

const TUNNEL_WEBINAIRE_PATH = /^\/suivi-des-indicateurs\/webinaires\/nouveau/;

/** En-tête des pages connectées du suivi des indicateurs ; le tunnel d'un webinaire n'a pas la navigation par onglets. */
export function StatistiquesHeader() {
  return <ConnectedHeader withNav={!TUNNEL_WEBINAIRE_PATH.test(usePathname() ?? "")} />;
}
