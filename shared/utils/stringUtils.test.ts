import { describe, expect, it } from "vitest";

import { escapeRegex } from "./stringUtils";

describe("escapeRegex()", () => {
  it("échappe les caractères spéciaux des expressions régulières", () => {
    expect(escapeRegex(".hello ( * $ ^")).toBe("\\.hello \\( \\* \\$ \\^");
    expect(escapeRegex("HELLO**")).toBe("HELLO\\*\\*");
    expect(escapeRegex("ABADIE (R)")).toBe("ABADIE \\(R\\)");
    expect(escapeRegex("a+b?c{1}[d]|e\\f")).toBe("a\\+b\\?c\\{1\\}\\[d\\]\\|e\\\\f");
  });

  it("laisse les autres caractères, dont le tiret, inchangés", () => {
    expect(escapeRegex("jean-pierre@exemple.fr")).toBe("jean-pierre@exemple\\.fr");
  });
});
