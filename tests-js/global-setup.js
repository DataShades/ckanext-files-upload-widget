// Builds the bundle once per test run, in memory, with the real Vite config.
// The widget tests evaluate exactly what CKAN serves, not the separate sources.
import { resolve } from "node:path";
import { build } from "vite";

export default async function setup(project) {
    const result = await build({
        configFile: resolve(import.meta.dirname, "../vite.config.mts"),
        logLevel: "warn",
        build: { write: false },
    });
    const [chunk] = (Array.isArray(result) ? result[0] : result).output;

    project.provide("bundle", chunk.code);
}
