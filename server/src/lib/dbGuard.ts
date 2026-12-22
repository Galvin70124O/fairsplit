/**
 * Guards for commands that write to whatever database they are given: the API tests and the seeds.
 * They keep the live Neon database out of reach. Messages never include the URL, because it holds the password.
 */
function parse(url: string | undefined) {
  try {
    const u = new URL(url ?? "");
    // Prisma lets ?host= override the host in the address, and the last one wins.
    return { host: (u.searchParams.getAll("host").at(-1) ?? u.hostname).toLowerCase(), port: u.port || "5432", path: u.pathname };
  } catch { return null; }
}

/** Host, port and database name. Neon's pooled host is the direct host with "-pooler" after its first label. */
const identity = (url: string) => {
  const u = parse(url);
  return u ? `${u.host.replace(/^([^.]+)-pooler\./, "$1.")}:${u.port}${u.path}` : url;
};
export const sameDatabase = (a: string, b: string): boolean => identity(a) === identity(b);

/** Throws unless `testUrl` is safe for the API tests: never Neon, and never the database in `liveUrls`. */
export function assertTestDatabase(testUrl: string, liveUrls: string[]): void {
  // The whole string, not the parsed host, so a URL that doesn't parse is refused too.
  if (/\.neon\.tech/i.test(testUrl)) throw new Error("Refusing to run API tests: TEST_DATABASE_URL points at Neon, where the live database is. Use a local, disposable database.");
  if (liveUrls.some(u => sameDatabase(u, testUrl))) throw new Error("Refusing to run API tests: TEST_DATABASE_URL points at the same database as DATABASE_URL. Use a separate, disposable database.");
}

/** Throws unless `url` is on this computer. The seeds create accounts whose password is in the public repo. */
export function assertLocalDatabase(url: string | undefined, command: string): void {
  if (["localhost", "127.0.0.1"].includes(parse(url)?.host ?? "")) return;
  throw new Error(`Refusing to run ${command}: DATABASE_URL must point to localhost or 127.0.0.1. It creates accounts with a publicly known password, so it is for local databases only.`);
}
