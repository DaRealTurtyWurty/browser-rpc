#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HOST_NAME = "dev.turtywurty.browser_rpc";
const EXTENSION_ID = "leiendkblpmllidnjnhggghicmmmmjoj";
const REGISTRY_KEYS = [
  `HKCU\\Software\\BraveSoftware\\Brave-Browser\\NativeMessagingHosts\\${HOST_NAME}`,
  `HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\${HOST_NAME}`,
];

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDir, "..");
const extensionDir = join(repoRoot, "chrome-extension");
const hostManifestPath =
  process.env.BROWSER_RPC_HOST_MANIFEST ||
  join(extensionDir, "host-manifest.local.json");
const hostExePath =
  process.env.BROWSER_RPC_EXE || join(repoRoot, "browser-rpc.exe");
const goBin = process.env.GO || "go";

if (process.platform !== "win32") {
  console.error("This installer registers Brave via the Windows registry.");
  process.exit(1);
}

function buildHost() {
  try {
    execFileSync(goBin, ["build", "-o", hostExePath, "."], {
      cwd: repoRoot,
      stdio: "inherit",
    });
  } catch (err) {
    if (err.code === "ENOENT") {
      console.error(`Could not find Go compiler: ${goBin}`);
      console.error("");
      console.error("Install Go and make sure go.exe is on PATH, or point this script at an existing native host executable:");
      console.error("");
      console.error("  set BROWSER_RPC_EXE=C:\\path\\to\\browser-rpc.exe");
      console.error("  npm run install:brave -- --no-build");
      console.error("");
      console.error("If Go is installed somewhere custom, set GO to the full go.exe path before running the installer.");
      process.exit(1);
    }

    process.exit(err.status ?? 1);
  }
}

if (!process.argv.includes("--no-build")) {
  buildHost();
} else if (!existsSync(hostExePath)) {
  console.error(`Missing native host executable: ${hostExePath}`);
  console.error("");
  console.error("Build it first, or set BROWSER_RPC_EXE to an existing browser-rpc.exe path.");
  process.exit(1);
}

mkdirSync(extensionDir, { recursive: true });

const manifest = {
  name: HOST_NAME,
  description: "Browser RPC Native Host",
  path: hostExePath,
  type: "stdio",
  allowed_origins: [`chrome-extension://${EXTENSION_ID}/`],
};

writeFileSync(hostManifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

for (const registryKey of REGISTRY_KEYS) {
  execFileSync(
    "reg",
    [
      "add",
      registryKey,
      "/ve",
      "/t",
      "REG_SZ",
      "/d",
      hostManifestPath,
      "/f",
    ],
    { stdio: "inherit" },
  );
}

console.log("");
console.log("Brave native messaging host registered.");
console.log(`Host: ${HOST_NAME}`);
console.log(`Extension ID: ${EXTENSION_ID}`);
console.log(`Manifest: ${hostManifestPath}`);
console.log(`Executable: ${hostExePath}`);
console.log("Registry keys:");
for (const registryKey of REGISTRY_KEYS) {
  console.log(`  ${registryKey}`);
}
console.log("");
console.log("Reload Browser RPC in brave://extensions after running this.");
