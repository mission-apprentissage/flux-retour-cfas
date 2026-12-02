export async function lireSaisieMasquee(question: string): Promise<string> {
  const { stdin, stderr } = process;
  if (!stdin.isTTY) {
    const morceaux: Buffer[] = [];
    for await (const morceau of stdin) morceaux.push(Buffer.from(morceau));
    return Buffer.concat(morceaux).toString("utf8").trim();
  }

  stderr.write(question);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding("utf8");

  return new Promise((resolve, reject) => {
    let saisie = "";
    const terminer = () => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener("data", surTouche);
      stderr.write("\n");
    };
    const surTouche = (touches: string) => {
      for (const touche of touches) {
        if (touche === "\r" || touche === "\n") {
          terminer();
          resolve(saisie.trim());
          return;
        }
        if (touche === "\u0003") {
          terminer();
          reject(new Error("Saisie interrompue"));
          return;
        }
        if (touche === "\u007f" || touche === "\b") {
          saisie = saisie.slice(0, -1);
        } else {
          saisie += touche;
        }
      }
    };
    stdin.on("data", surTouche);
  });
}
