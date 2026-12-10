export function calculerAge(dateDeNaissance: Date | string, maintenant: Date = new Date()): number {
  const naissance = new Date(dateDeNaissance);
  const age = maintenant.getFullYear() - naissance.getFullYear();
  const anniversairePasse =
    maintenant.getMonth() > naissance.getMonth() ||
    (maintenant.getMonth() === naissance.getMonth() && maintenant.getDate() >= naissance.getDate());
  return anniversairePasse ? age : age - 1;
}
