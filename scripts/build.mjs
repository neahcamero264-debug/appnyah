import { cp, mkdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const outputDirectory = resolve(projectRoot, "dist");
const requiredFiles = [
    "index.html",
    "style.css",
    "script.js",
    "pwa.js",
    "service-worker.js",
    "manifest.json"
];
const optionalDirectories = ["images", "icons"];

await rm(outputDirectory, { recursive: true, force: true });
await mkdir(outputDirectory, { recursive: true });

for (const name of requiredFiles) {
    await cp(resolve(projectRoot, name), resolve(outputDirectory, name));
}

for (const name of optionalDirectories) {
    const source = resolve(projectRoot, name);

    if (existsSync(source)) {
        await cp(source, resolve(outputDirectory, name), { recursive: true });
    }
}

console.log("Static site built in dist/.");
