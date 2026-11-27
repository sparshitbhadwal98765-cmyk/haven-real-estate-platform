import { spawn, spawnSync } from "node:child_process";

const preparation = spawnSync(process.execPath, ["scripts/prepare.mjs"], { stdio: "inherit", env: process.env });
if (preparation.error) throw preparation.error;
if (preparation.status !== 0) process.exit(preparation.status ?? 1);

const next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev"], { stdio: "inherit", env: process.env });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => next.kill(signal));
next.on("error", (error) => { console.error(error); process.exitCode = 1; });
next.on("exit", (code, signal) => { process.exitCode = code ?? (signal ? 1 : 0); });
