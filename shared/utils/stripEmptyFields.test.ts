import { describe, expect, it } from "vitest";

import { stripEmptyFields } from "./stripEmptyFields";

describe("stripEmptyFields()", () => {
  it('supprime les champs undefined, null, et "" à la racine et imbriqués', () => {
    const output = stripEmptyFields({
      a: 1,
      b: 2,
      c: 3,
      d: null,
      e: undefined,
      f: "",
      g: 0,
      h: false,
      i: [],
      j: [null, "", undefined],
      nested: {
        a: 1,
        b: undefined,
        c: [],
      },
    });
    expect(output).toStrictEqual({
      a: 1,
      b: 2,
      c: 3,
      g: 0,
      h: false,
      i: [],
      j: [null, "", undefined],
      nested: { a: 1, c: [] },
    });
  });
});
