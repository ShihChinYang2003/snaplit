import { readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
process.chdir(root);
const base = JSON.parse(readFileSync("wrangler.json", "utf8"));
const id = process.env.SNAPLIT_D1_ID || base.d1_databases[0].database_id;
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) || id === "00000000-0000-4000-8000-000000000000") {
  throw new Error("Set SNAPLIT_D1_ID to the actual database UUID before deploying.");
}
const config = "dist/server/wrangler.json";
if (!existsSync(config)) throw new Error("Run pnpm build before pnpm deploy.");
const built = JSON.parse(readFileSync(config, "utf8"));
if (!built.d1_databases.some(d => d.binding === "DB" && d.database_id === id)) {
  throw new Error("The build does not contain your D1 database UUID. Rebuild with SNAPLIT_D1_ID set.");
}
const wrangler = fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url));
const runner = (args) => {
  const result = spawnSync(process.execPath, [wrangler, ...args], { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("Wrangler command failed: " + args.slice(0, 3).join(" "));
};
const temp = "wrangler.deploy.json";
if (existsSync(temp)) throw new Error("Remove the stale wrangler.deploy.json before retrying.");
try {
  writeFileSync(temp, JSON.stringify({ ...base, d1_databases: [{ ...base.d1_databases[0], database_id: id }] }, null, 2), { flag: "wx" });
  runner(["d1", "migrations", "apply", "DB", "--remote", "--config", temp]);
  runner(["deploy", "--config", config]);
} finally {
  rmSync(temp, { force: true });
}
