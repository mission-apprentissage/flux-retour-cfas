import { describe, expect, it } from "vitest";

import { extensions } from "../models/parts/zodPrimitives";

describe("extensions.phone", () => {
  it.each([
    ["06 90 12 34 56", "+590690123456"],
    ["06 91 23 45 67", "+590691234567"],
    ["06 96 12 34 56", "+596696123456"],
    ["06 97 30 12 34", "+596697301234"],
    ["06 92 12 34 56", "+262692123456"],
    ["06 39 40 12 34", "+262639401234"],
    ["06 94 20 12 34", "+594694201234"],
    ["06 12 34 56 78", "0612345678"],
  ])("accepte le mobile %s", (input, expected) => {
    expect(extensions.phone().parse(input)).toBe(expected);
  });
});
