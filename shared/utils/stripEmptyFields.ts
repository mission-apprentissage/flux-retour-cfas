export function stripEmptyFields<T extends object>(object: T): T {
  return Object.entries(object).reduce<Record<string, unknown>>((acc, [key, value]) => {
    if (typeof value !== "undefined" && value !== null && value !== "") {
      acc[key] = value?.constructor?.name === "Object" ? stripEmptyFields(value) : value;
    }
    return acc;
  }, {}) as T;
}
