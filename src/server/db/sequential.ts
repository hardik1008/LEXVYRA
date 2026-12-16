/**
 * Runs query thunks one after another. A transaction holds one connection,
 * and node-postgres does not allow overlapping queries on a client, so
 * Promise.all over queries in the same transaction gains nothing and is
 * deprecated by the driver.
 */
export async function sequential<const T extends readonly (() => unknown)[]>(fns: T): Promise<{ -readonly [K in keyof T]: Awaited<ReturnType<T[K]>> }> {
  const out: unknown[] = [];
  for (const f of fns) out.push(await f());
  return out as { -readonly [K in keyof T]: Awaited<ReturnType<T[K]>> };
}
