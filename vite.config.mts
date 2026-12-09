import { resolve } from "path";
import { defineConfig } from "vitest/config";

const assets = resolve(import.meta.dirname, "ckanext/files_upload_widget/assets");

export default defineConfig({
    // nothing to copy: the output goes straight into assets/
    publicDir: false,
    plugins: [
        {
            // webassets concatenates the scripts of all the extensions: a
            // leading `;` stops the IIFE from calling the end of the previous one
            name: "prepend-semicolon",
            generateBundle(_options, bundle) {
                for (const chunk of Object.values(bundle)) {
                    if (chunk.type === "chunk") {
                        chunk.code = ";" + chunk.code + "\n";
                    }
                }
            },
        },
    ],

    build: {
        lib: {
            entry: resolve(assets, "ts/main.ts"),
            formats: ["iife"],
            fileName: () => "files-upload-widget.js",
            name: "filesUploadWidget",
        },
        outDir: resolve(assets, "scripts"),
        emptyOutDir: false,
        // webassets minifies it (rjsmin) in production, keep it readable here
        minify: false,
    },

    test: {
        include: ["tests-js/**/*.test.{js,ts}"],
        globalSetup: ["tests-js/global-setup.js"],
    },
});
