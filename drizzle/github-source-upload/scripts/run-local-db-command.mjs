import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const targetScript = process.argv[2];
if (!targetScript) {
  throw new Error("Pass the database script to run (for example scripts/migrate.ts).");
}

const server = spawn(
  process.execPath,
  [
    "node_modules/@electric-sql/pglite-socket/dist/scripts/server.js",
    "--db=./.local/postgres",
    "--max-connections=1",
  ],
  { cwd: process.cwd(), stdio: ["ignore", "pipe", "inherit"] },
);

let serverOutput = "";
let ready;
const serverReady = new Promise((resolve, reject) => {
  ready = resolve;
  server.stdout.setEncoding("utf8");
  server.stdout.on("data", (chunk) => {
    process.stdout.write(chunk);
    serverOutput = (serverOutput + chunk).slice(-4000);
    if (serverOutput.includes("PGLiteSocketServer listening on")) resolve();
  });
  server.once("error", reject);
  server.once("exit", (code, signal) => {
    if (!ready) return;
    reject(new Error(`Local database server exited before listening (${code ?? signal}).`));
    ready = undefined;
  });
});

const stopServer = async () => {
  if (server.exitCode !== null || server.signalCode !== null) return;
  server.kill("SIGINT");
  await Promise.race([
    new Promise((resolve) => server.once("exit", resolve)),
    delay(6000).then(() => {
      if (server.exitCode === null && server.signalCode === null) server.kill("SIGKILL");
    }),
  ]);
};

let exitCode = 1;
try {
  await Promise.race([
    serverReady,
    delay(30000).then(() => {
      throw new Error("Timed out waiting for the local database server.");
    }),
  ]);

  const command = spawn(
    process.execPath,
    ["--conditions=react-server", "--import", "tsx", targetScript],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:5432/postgres",
      },
      stdio: "inherit",
    },
  );
  exitCode = await new Promise((resolve, reject) => {
    command.once("error", reject);
    command.once("exit", (code, signal) => resolve(code ?? (signal ? 1 : 0)));
  });
} catch (error) {
  console.error(error);
} finally {
  ready = undefined;
  await stopServer();
}

process.exitCode = exitCode;
