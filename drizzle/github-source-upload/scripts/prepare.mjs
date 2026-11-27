import { spawnSync } from "node:child_process";

for (const script of ["scripts/migrate.ts", "scripts/seed.ts"]) {
  const result = spawnSync(process.execPath, ["--conditions=react-server", "--import", "tsx", script], { stdio: "inherit", env: process.env });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
