import { resolve } from "path";
import handlebars from "vite-plugin-handlebars";
import fs from "node:fs/promises";

import { viteStaticCopy } from "vite-plugin-static-copy";
import { generateMarkdownPages } from "./template-pages";
import { downloadSpeciesPluginTabAssets } from "./plugin-tabs-assets";
import { console } from "node:inspector";

import fg from "fast-glob";
import path, { basename, dirname, extname } from "node:path";
import { createClient, defaultPlugins } from "@hey-api/openapi-ts";
import type { PreRenderedChunk } from "rollup";
import {
    generateNewsPartial,
    generateRecentPostsJson,
} from "./template-news";
import { buildBootstrap5Bundle } from "./bs5-bundle";
import { compileWithDarkMode } from "./dark-mode";
import { BOOTSTRAP3_THEME_COLORS, DARK_SELECTOR } from "./theme-colors";
import { bannerLogo, vbpFaviconPlugin } from "./vbp-logo";
import { writeThemeDefaults } from "./theme-defaults";
import { themeInitHtml } from "@inbo/vbp-branding/theme";

writeThemeDefaults();

const replacements = {
    loginStatus: "login-status-dependent",
    loginURL: "replace-with-authui-onclick",
    logoutURL: "replace-with-authui-onclick",
};

export default {
    root: resolve(__dirname, "src"),
    publicDir: resolve(__dirname, "./public"),
    build: {
        outDir: resolve(__dirname, "./dist"),
        emptyOutDir: true,
        sourcemap: true, // Enable source maps for debugging
        rollupOptions: {
            input: {
                index: resolve(__dirname, "./src/index.html"),
                head: resolve(__dirname, "./src/head.html"),
                banner: resolve(__dirname, "./src/banner.html"),
                footer: resolve(__dirname, "./src/footer.html"),
                settings: resolve(__dirname, "./src/settings.ts"),
                "user-profile": resolve(__dirname, "./src/my-profile.html"),
                "user-profile-colors": resolve(
                    __dirname,
                    "./src/my-profile/colors.html",
                ),
                "user-profile-colors-preview": resolve(
                    __dirname,
                    "./src/my-profile/colors-preview.html",
                ),
                // Preset switcher of the colour theme previews, also loaded by
                // the Bootstrap 5 preview (bs5-bundle.ts) as /js/theme-preview.js
                "theme-preview": resolve(
                    __dirname,
                    "./src/theme/preview-switcher.ts",
                ),
                bootstrap: resolve(__dirname, "./src/portal/bootstrap.scss"),
                "bootstrap-theme": resolve(
                    __dirname,
                    "./src/portal/ala/bootstrap-theme.css",
                ),
                "font-awesome": resolve(
                    __dirname,
                    "./src/portal/font-awesome.scss",
                ),
                "ala-styles": resolve(
                    __dirname,
                    "./src/portal/ala/ala-styles.css",
                ),
                application: resolve(
                    __dirname,
                    "src/portal/ala/application.js",
                ),
                // To allow inclusion in spatial portal
                auth: resolve(__dirname, "src/auth/auth.ts"),
                ...(await generateMarkdownPages({
                    globPattern: "./pages/**/*",
                    template: "src/pages/pages-layout.html",
                    templateTitleString: "{{{title}}}",
                    templateDescriptionString: "{{{description}}}",
                    templateContentString: "{{{content}}}",
                    outputFolder: "./src/pages",
                })),
                ...(await downloadSpeciesPluginTabAssets({
                    outputFolder: "./src/abv",
                    assetsS3RelativePath: "ABV/abv-content.zip",
                    assetsFilepath: "./abv-assets.zip",
                })),
                ...(await downloadSpeciesPluginTabAssets({
                    outputFolder: "./src/faunabeheer",
                    assetsS3RelativePath: "faunabeheer/faunabeheer-content.zip",
                    assetsFilepath: "./faunabeheer-assets.zip",
                })),
                ...(await downloadSpeciesPluginTabAssets({
                    outputFolder: "./src/ecopedia",
                    assetsS3RelativePath: "ecopedia/ecopedia-content.zip",
                    assetsFilepath: "./ecopedia-assets.zip",
                })),
            },
            output: {
                entryFileNames: (chunkInfo: PreRenderedChunk) => {
                    console.log("Chunk file name:", chunkInfo.name);
                    return `js/[name].js`;
                },
                chunkFileNames: `js/[name].js`,
                assetFileNames: ({ name, originalFileName }) => {
                    // Some custom naming rules to match expectations for the ala services
                    console.log("Asset file name:", name);

                    if (name.endsWith(".css")) {
                        if (name === "ala-styles.css") {
                            return `css/${name}`;
                        }

                        return `css/${name.replace(/\.css$/, ".min.css")}`;
                    } else if (
                        name.endsWith(".woff") ||
                        name.endsWith(".woff2") ||
                        name.endsWith(".ttf") ||
                        name.endsWith(".eot") ||
                        originalFileName.includes("fonts/bootstrap")
                    ) {
                        return `fonts/${name}`;
                    } else if (
                        name.endsWith(".jpg") ||
                        name.endsWith(".webp") ||
                        name.endsWith(".png") ||
                        name.endsWith(".svg")
                    ) {
                        return `images/${name}`;
                    } else if (name.endsWith(".js")) {
                        return `js/${name}`;
                    }
                    // For other file types, use the default output format with hash
                    return `assets/${name}`;
                },
            },
        },
    },
    css: {
        preprocessorOptions: {
            scss: {
                quietDeps: true,
                silenceDeprecations: [
                    "color-functions",
                    "global-builtin",
                    "import",
                ],
            },
        },
    },
    plugins: [
        // Bootstrap 3 following the theme colours: compiled by theme-bridge.ts,
        // vite gets the resulting css (which is valid scss) as the source of
        // the module
        {
            name: "vbp-themed-bootstrap",
            enforce: "pre",
            async load(id: string) {
                const entry = resolve(__dirname, "src/portal/bootstrap.scss");
                if (id.split("?")[0] !== entry) {
                    return null;
                }
                const { css, themed, fixed, dark } = await compileWithDarkMode({
                    entry,
                    colors: BOOTSTRAP3_THEME_COLORS,
                    loadPaths: [resolve(__dirname, "node_modules")],
                    darkPrelude: '@import "bootstrap3-dark";',
                    darkSelector: DARK_SELECTOR,
                });
                // console is imported from node:inspector in this file
                globalThis.console.log(
                    `Bootstrap 3 theming: ${themed} declarations follow the theme, ${fixed.length} keep the default colour, ${dark} change in dark mode`,
                );
                return css;
            },
        },
        // /favicon.ico and /favicon.svg rendered from the logo, see vbp-logo.ts
        vbpFaviconPlugin(),
        {
            name: "generate-openapi-clients",
            apply: "build",
            async buildStart() {
                (await fg.glob("./src/common/clients/*.yml")).forEach(
                    async (schema) => {
                        const serviceName = basename(schema, ".yml");
                        await createClient({
                            input: schema,
                            output: `./src/common/clients/.generated/${serviceName}`,
                            plugins: [
                                ...defaultPlugins,
                                "@hey-api/client-fetch",
                            ],
                        });
                    },
                );
            },
        },
        // Copy JS libraries, cannot be bundled by Vite because they aren't ES modules
        viteStaticCopy({
            targets: [
                // The auth service worker is shared with the React applications
                // and comes prebuilt (classic script, firefox does not support
                // module workers). It has to be served from the root to be
                // allowed to control scope "/".
                {
                    src: "../node_modules/@inbo/vbp-branding/dist/service-worker.js",
                    dest: ".",
                    rename: { stripBase: true },
                },
                {
                    src: "../node_modules/jquery/dist/jquery.min.js",
                    dest: "js",
                    // vite-plugin-static-copy v4 keeps the directory structure
                    // by default; strip it to copy flat like v1-v3 did
                    rename: { stripBase: true },
                },
                {
                    src: "../node_modules/jquery-migrate/dist/jquery-migrate.min.js",
                    dest: "js",
                    rename: {
                        stripBase: true,
                        name: "jquery-migration.min.js",
                    },
                },
                {
                    src: "../node_modules/bootstrap-sass/assets/javascripts/bootstrap.min.js",
                    dest: "js",
                    rename: { stripBase: true },
                },
            ],
        }),
        {
            name: "generate-news-items-partial",
            enforce: "pre",
            async buildStart() {
                await generateNewsPartial();
            },
        },
        // News feed polled by the alerts service ("Nieuws en updates" alert)
        {
            name: "generate-recent-posts-json",
            apply: "build",
            async generateBundle() {
                this.emitFile({
                    type: "asset",
                    fileName: "recentposts.json",
                    source: await generateRecentPostsJson(),
                });
            },
        },
        // Workaround for vite-plugin-handlebars@1.5.0 Windows path separator bugs:
        // 1. Partial registration uses `replace(`${dir}/`, '')` with a hardcoded forward
        //    slash which never matches Windows backslash paths, so partials get registered
        //    under their full path instead of short name.
        // 2. The `resolve-from-root` helper emits absolute Windows paths (C:\...) which
        //    Rollup cannot resolve as module imports.
        // Both are fixed by pre-registering partials and overriding the helper here,
        // using the shared Handlebars instance (Node.js CJS module cache).
        {
            name: "register-handlebars-partials",
            enforce: "pre",
            async buildStart() {
                const { default: Handlebars } = await import("handlebars");
                // Override to emit root-relative URLs (/auth/auth.ts) instead of
                // absolute Windows filesystem paths that Rollup cannot resolve.
                Handlebars.registerHelper(
                    "resolve-from-root",
                    function (filePath: string) {
                        return "/" + filePath;
                    },
                );
                // The logo comes from @inbo/vbp-branding, see vbp-logo.ts
                Handlebars.registerPartial("vbp-logo", await bannerLogo());
                // The colour theme and mode, applied before the page renders
                Handlebars.registerPartial("theme-init", themeInitHtml);
                const validExts = new Set([".html", ".hbs"]);
                const partialDirs = [
                    resolve(__dirname, "src/partials"),
                    resolve(__dirname, "src/index"),
                ];
                for (const dir of partialDirs) {
                    try {
                        const entries = await fs.readdir(dir, {
                            withFileTypes: true,
                        });
                        for (const entry of entries) {
                            if (!entry.isFile()) continue;
                            const ext = extname(entry.name);
                            if (!validExts.has(ext)) continue;
                            const name = basename(entry.name, ext);
                            const content = await fs.readFile(
                                resolve(dir, entry.name),
                                "utf-8",
                            );
                            Handlebars.registerPartial(name, content);
                        }
                    } catch {
                        // Directory may not exist yet
                    }
                }
            },
        },
        // Allow using partials to construct html files similar to what the ala services do
        handlebars({
            partialDirectory: [
                resolve(__dirname, "src/partials"),
                resolve(__dirname, "src/index"),
            ],
        }),
        // Perform tag replacement on non template html files to match the ala services AlaTagLib erplacements
        {
            name: "AlaTagLibReplacement",
            enforce: "post",
            async transformIndexHtml(html, { path }) {
                let result = html;

                if (
                    !["/banner.html", "/footer.html", "head.html"].includes(
                        path,
                    )
                ) {
                    console.log("Transforming HTML for:", path);

                    console.log("Replacing TagLib entries in HTML for:", path);
                    for (const [key, value] of Object.entries(replacements)) {
                        result = result.replaceAll(`::${key}::`, value);
                    }
                }

                return result;
            },
        },
        // Copy header/footer assets to support bootstrap5
        {
            name: "AlaBootstrap5",
            enforce: "post",
            async writeBundle() {
                for (const { src, dest } of [
                    {
                        src: "head.html",
                        dest: "head.mustache",
                    },
                    {
                        src: "banner.html",
                        dest: "banner.mustache",
                    },
                    {
                        src: "footer.html",
                        dest: "footer.mustache",
                    },
                ]) {
                    await fs.copyFile(
                        path.resolve(__dirname, `dist/${src}`),
                        path.resolve(__dirname, `dist/${dest}`),
                    );
                }
            },
        },
        // Header/footer bundle for services using the ala-bootstrap5 grails plugin,
        // served from /bs5 next to the bootstrap 3 bundle at the root
        {
            name: "VbpBootstrap5Bundle",
            enforce: "post",
            async buildStart() {
                for (const file of await fg.glob("./src/bs5/**/*")) {
                    this.addWatchFile(resolve(__dirname, file));
                }
            },
            async writeBundle() {
                await buildBootstrap5Bundle({
                    projectDir: __dirname,
                    distDir: resolve(__dirname, "dist"),
                });
            },
        },
    ],
    server: {
        sourcemapIgnoreList: false, // Include all files in source maps
        proxy: {
            "^/(api/lists|lists|image-service)/": {
                target: "https://natuurdata.dev.inbo.be",
                changeOrigin: true,
            },
        },
    },
    test: {
        environment: "happy-dom",
    },
};
