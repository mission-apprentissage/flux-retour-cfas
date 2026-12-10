/**
 * Renvoie une copie de l'objet en paramètre dont les propriétés ont été préfixées.
 * @param prefix
 * @param obj
 * @returns
 */
export function addPrefixToProperties<Prefix extends string, Obj extends object, PrefixedObj = AddPrefix<Prefix, Obj>>(
  prefix: Prefix,
  obj: Obj
): PrefixedObj {
  const newObj = {} as PrefixedObj;

  for (const key in obj) {
    // @ts-expect-error
    newObj[`${prefix}${key}`] = obj[key];
  }

  return newObj;
}

export type AddPrefix<Prefix extends string, T> = {
  [K in keyof T as `${Prefix}${string & K}`]: T[K];
};
