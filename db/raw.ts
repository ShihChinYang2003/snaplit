import { env } from "cloudflare:workers";

export function getD1(): D1Database {
  if (!env.DB) throw new Error("Shared storage is unavailable");
  return env.DB;
}
