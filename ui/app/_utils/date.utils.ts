import { formatDistanceToNow } from "date-fns/formatDistanceToNow";
import { fr } from "date-fns/locale";
import { calculerAge } from "shared";

export function formatDate(dateString: string | Date | null | undefined) {
  if (!dateString) return "";
  return new Date(dateString).toLocaleDateString("fr-FR");
}

export function getAge(dateString: string | Date | null | undefined) {
  if (!dateString) return "";
  return calculerAge(dateString);
}

export function formatRelativeDate(date: Date | string): string {
  const d = new Date(date);
  const today = new Date();
  const diffMs = today.setHours(0, 0, 0, 0) - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return "aujourd'hui";
  if (diffDays === 1) return "hier";
  return `il y a ${diffDays} jours`;
}

export function formatIlYa(date: Date | string): string {
  return formatDistanceToNow(new Date(date), { locale: fr, addSuffix: true });
}

export function formatAnnee(annee: number): string {
  return annee === 1 ? "1ère année" : `${annee}ème année`;
}
