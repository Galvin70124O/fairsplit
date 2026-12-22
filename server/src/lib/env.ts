const warned = new Set<string>();

/**
 * A whole-number setting from the environment, at least `min`. Unset or empty means the default. Anything else that
 * doesn't fit ("ten", "-1", "2.5", "Infinity") also means the default, with one warning per value: Number() would turn
 * it into NaN or Infinity, and a limit compared with those never stops anything.
 */
export function wholeNumber(name: string, fallback: number, min = 1): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  if (/^\d+$/.test(raw) && Number.isSafeInteger(Number(raw)) && Number(raw) >= min) return Number(raw);
  const message = `${name}="${raw}" is not a whole number of ${min} or more. Using ${fallback}.`;
  if (!warned.has(message)) { warned.add(message); console.warn(message); }
  return fallback;
}
