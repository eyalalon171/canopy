/**
 * `object` with its optional field `key` set to `value` (in its place, when it had one), or without the field when
 * `value` is undefined.
 */
export function withOptional<T extends object, K extends keyof T>(
  object: T,
  key: K,
  value: T[K] | undefined,
): T {
  const entries = Object.entries(object).filter(([name]) => name !== key || value !== undefined);
  const at = entries.findIndex(([name]) => name === key);
  if (value !== undefined) {
    if (at >= 0) entries[at] = [key as string, value];
    else entries.push([key as string, value]);
  }
  return Object.fromEntries(entries) as T;
}
