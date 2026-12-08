export async function sleep(durationMs: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, durationMs));
}

export const getNestedValue = (obj: object, path: string): unknown =>
  path.split(".").reduce<unknown>((acc, part) => (acc as Record<string, unknown> | null | undefined)?.[part], obj);
