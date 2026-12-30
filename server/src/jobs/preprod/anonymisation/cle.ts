import { createHmac } from "node:crypto";

export type Partie = string | number | null | undefined;

const LONGUEUR_MINIMALE_SECRET = 32;
const OCTETS_ENTIER = 6;
const BORNE_ENTIER = 2 ** (8 * OCTETS_ENTIER);

export class Cle {
  readonly #secret: Buffer;

  constructor(secret: string) {
    if (secret.length < LONGUEUR_MINIMALE_SECRET) {
      throw new Error(`La clé d'anonymisation doit compter au moins ${LONGUEUR_MINIMALE_SECRET} caractères`);
    }
    this.#secret = Buffer.from(secret, "utf8");
  }

  octets(usage: string, ...parties: Partie[]): Buffer {
    const hmac = createHmac("sha256", this.#secret);
    hmac.update(usage);
    for (const partie of parties) {
      hmac.update("\u0000");
      hmac.update(String(partie ?? ""));
    }
    return hmac.digest();
  }

  entier(usage: string, borne: number, ...parties: Partie[]): number {
    return this.octets(usage, ...parties).readUIntBE(0, OCTETS_ENTIER) % borne;
  }

  fraction(usage: string, ...parties: Partie[]): number {
    return this.octets(usage, ...parties).readUIntBE(0, OCTETS_ENTIER) / BORNE_ENTIER;
  }

  hex(usage: string, longueur: number, ...parties: Partie[]): string {
    return this.octets(usage, ...parties)
      .toString("hex")
      .slice(0, longueur);
  }

  chiffres(usage: string, longueur: number, ...parties: Partie[]): string {
    const octets = this.octets(usage, ...parties);
    return Array.from({ length: longueur }, (_, index) => String(octets[index % octets.length] % 10)).join("");
  }
}
