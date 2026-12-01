import { WEBINAIRE_MODELES_DEFINITIONS, type WebinaireModele } from "shared/constants/webinaires";

/** Date (`AAAA-MM-JJ`) et heures (`HH:mm`) saisies, en heure de Paris : ce que renvoient les champs natifs. */
export interface InfosWebinaire {
  date: string;
  heureDebut: string;
  heureFin: string;
  lienVisio: string;
}

export const INFOS_VIDES: InfosWebinaire = { date: "", heureDebut: "", heureFin: "", lienVisio: "" };

export type ChampInfos = keyof InfosWebinaire | "titre";

export type ErreursInfos = Partial<Record<ChampInfos, string>>;

const TITRE_LONGUEUR_MAX = 250;

/** Jour et heure courants à Paris, au format des champs de saisie. */
export function maintenantParis(maintenant: Date): { date: string; heure: string } {
  const [date, heure] = maintenant.toLocaleString("sv-SE", { timeZone: "Europe/Paris" }).split(" ");
  return { date, heure: heure.slice(0, 5) };
}

const enMinutes = (heure: string) => {
  const [heures, minutes] = heure.split(":").map(Number);
  return heures * 60 + minutes;
};

/** Durée en minutes ; `null` tant que les deux heures ne sont pas saisies. Négative ou nulle si la fin n'est pas après. */
export const dureeMinutes = (heureDebut: string, heureFin: string): number | null =>
  heureDebut && heureFin ? enMinutes(heureFin) - enMinutes(heureDebut) : null;

/** « 45 min », « 1 h », « 1 h 30 » ; vide quand la durée n'a pas de sens. */
export function libelleDuree(minutes: number | null): string {
  if (minutes === null || minutes <= 0) return "";
  const heures = Math.floor(minutes / 60);
  const reste = minutes % 60;
  if (heures === 0) return `${reste} min`;
  return reste === 0 ? `${heures} h` : `${heures} h ${String(reste).padStart(2, "0")}`;
}

/** Titre proposé pour un modèle, suivi de l'organisation de l'organisateur : « … [Webinaire DDETS Gironde] ». */
export const titrePrerempli = (modele: WebinaireModele | null, organisation?: string | null) => {
  const base = WEBINAIRE_MODELES_DEFINITIONS[modele ?? "sans_modele"].titrePrerempli;
  return organisation ? `${base} [Webinaire ${organisation}]` : base;
};

const estAdresseHttps = (valeur: string) => {
  try {
    return new URL(valeur).protocol === "https:";
  } catch {
    return false;
  }
};

/** Manques de l'étape : le webinaire doit commencer dans le futur, finir après son début, avoir un titre et un lien. */
export function validerInfos(infos: InfosWebinaire, titre: string, maintenant: Date): ErreursInfos {
  const erreurs: ErreursInfos = {};
  const aujourdhui = maintenantParis(maintenant);

  if (!infos.date) erreurs.date = "Indiquez la date du webinaire";
  else if (infos.date < aujourdhui.date) erreurs.date = "La date du webinaire doit être à venir";

  if (!infos.heureDebut) erreurs.heureDebut = "Indiquez l'heure de début";
  else if (!erreurs.date && infos.date === aujourdhui.date && infos.heureDebut <= aujourdhui.heure) {
    erreurs.heureDebut = "L'heure de début doit être à venir";
  }

  if (!infos.heureFin) erreurs.heureFin = "Indiquez l'heure de fin";
  else if (infos.heureDebut && enMinutes(infos.heureFin) <= enMinutes(infos.heureDebut)) {
    erreurs.heureFin = "L'heure de fin doit être après l'heure de début";
  }

  if (!titre.trim()) erreurs.titre = "Donnez un titre à votre webinaire";
  else if (titre.trim().length > TITRE_LONGUEUR_MAX) {
    erreurs.titre = `Le titre ne doit pas dépasser ${TITRE_LONGUEUR_MAX} caractères`;
  }

  if (!infos.lienVisio.trim()) erreurs.lienVisio = "Indiquez le lien de la visioconférence";
  else if (!estAdresseHttps(infos.lienVisio.trim())) {
    erreurs.lienVisio = "Saisissez une adresse complète, commençant par https://";
  }

  return erreurs;
}
