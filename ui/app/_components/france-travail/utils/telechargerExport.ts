export async function telechargerExport(url: string, prefixeNomFichier: string) {
  const response = await fetch(url, {
    method: "GET",
    credentials: "include",
  });

  if (!response.ok) {
    throw new Error("Erreur lors du téléchargement");
  }

  const blob = await response.blob();
  const urlObjet = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = urlObjet;

  const contentDisposition = response.headers.get("content-disposition");
  let filename = `${prefixeNomFichier}-${new Date().toISOString().split("T")[0]}.xlsx`;
  if (contentDisposition) {
    const filenameMatch = contentDisposition.match(/filename="?([^"]+)"?/);
    if (filenameMatch) {
      filename = filenameMatch[1];
    }
  }
  a.download = filename;

  document.body.appendChild(a);
  a.click();
  window.URL.revokeObjectURL(urlObjet);
  document.body.removeChild(a);
}
