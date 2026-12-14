import fs from "node:fs/promises";
import { createRequire } from "node:module";
import { Resvg } from "@resvg/resvg-js";
import type { Plugin } from "vite";

/**
 * The VBP logo comes from the @inbo/vbp-branding package (src/static/logo.svg
 * there), the single source of the artwork:
 * - inlined in the banners as the `vbp-logo` handlebars partial, so its
 *   colours (css variables, see vbp-logo-colors in
 *   src/portal/vbp-style/variables.scss) can follow the colour theme
 * - rendered to /favicon.ico and /favicon.svg at build time
 */

const require = createRequire(import.meta.url);

// The parts of the logo the theme colours, as classes on its groups
const REQUIRED_CLASSES = ["logo-base", "logo-body", "logo-eye", "logo-detail"];

let source: Promise<string> | undefined;

/** The logo svg as published by @inbo/vbp-branding */
export function logoSource(): Promise<string> {
    source ??= (async () => {
        let file: string;
        try {
            file = require.resolve("@inbo/vbp-branding/logo.svg");
        } catch (error) {
            throw new Error(
                "@inbo/vbp-branding does not export logo.svg, upgrade it to 1.1.5 or later",
                { cause: error },
            );
        }
        const svg = await fs.readFile(file, "utf-8");
        if (!/^<svg[^>]*\bclass="vbp-logo"/.test(svg.trim())) {
            throw new Error(`${file} is not the VBP logo: no root <svg class="vbp-logo">`);
        }
        for (const name of REQUIRED_CLASSES) {
            if (!svg.includes(`class="${name}"`)) {
                throw new Error(`${file} lacks the "${name}" part the colour theme sets`);
            }
        }
        return svg.trim();
    })();
    return source;
}

/** The logo as inlined in the banners */
export async function bannerLogo(): Promise<string> {
    // width and height: the banner size of the logo while the stylesheet that
    // sizes it (banner.scss) is not loaded yet, or is a cached version from
    // before the logo was inline, which would make it fill the page
    const svg = (await logoSource()).replace(
        /^<svg\b/,
        '<svg role="img" aria-label="Vlaams Biodiversiteitsportaal logo" width="42" height="42"',
    );
    // Partials are rendered by handlebars, and the Bootstrap 5 ones by mustache
    // in the services as well
    if (/{{|}}/.test(svg)) {
        throw new Error("The logo svg contains mustache delimiters");
    }
    return svg;
}

/**
 * The logo with fixed colours, for use as an image: without its stylesheet
 * (colourways and css variables), the colours of the artwork itself remain.
 */
export async function staticLogo(): Promise<string> {
    return (await logoSource())
        .replace(/<style>[\s\S]*?<\/style>\s*/, "")
        .replace(/\sclass="[^"]*"/g, "");
}

const ICO_SIZES = [16, 32, 48, 256];

/** A .ico with a png per size (supported by every browser since IE 11) */
export async function faviconIco(): Promise<Buffer> {
    const svg = await staticLogo();
    const pngs = ICO_SIZES.map((size) =>
        new Resvg(svg, {
            fitTo: { mode: "width", value: size },
            background: "rgba(0, 0, 0, 0)",
        })
            .render()
            .asPng(),
    );

    const header = Buffer.alloc(6);
    header.writeUInt16LE(0, 0); // reserved
    header.writeUInt16LE(1, 2); // icon
    header.writeUInt16LE(pngs.length, 4);

    let offset = header.length + 16 * pngs.length;
    const entries = pngs.map((png, i) => {
        const size = ICO_SIZES[i];
        const entry = Buffer.alloc(16);
        entry.writeUInt8(size >= 256 ? 0 : size, 0); // width, 0 means 256
        entry.writeUInt8(size >= 256 ? 0 : size, 1); // height
        entry.writeUInt8(0, 2); // no palette
        entry.writeUInt8(0, 3); // reserved
        entry.writeUInt16LE(1, 4); // colour planes
        entry.writeUInt16LE(32, 6); // bits per pixel
        entry.writeUInt32LE(png.length, 8);
        entry.writeUInt32LE(offset, 12);
        offset += png.length;
        return entry;
    });

    return Buffer.concat([header, ...entries, ...pngs]);
}

/** Emits /favicon.ico and /favicon.svg, also served by the dev server */
export function vbpFaviconPlugin(): Plugin {
    const files = async () => ({
        "favicon.ico": await faviconIco(),
        "favicon.svg": await staticLogo(),
    });
    const types: Record<string, string> = {
        "favicon.ico": "image/x-icon",
        "favicon.svg": "image/svg+xml",
    };

    return {
        name: "vbp-favicon",
        async generateBundle() {
            for (const [fileName, source] of Object.entries(await files())) {
                this.emitFile({ type: "asset", fileName, source });
            }
        },
        configureServer(server) {
            server.middlewares.use(async (req, res, next) => {
                const name = req.url?.split("?")[0].replace(/^\//, "") ?? "";
                if (!(name in types)) {
                    return next();
                }
                const content = (await files())[name as keyof Awaited<ReturnType<typeof files>>];
                res.setHeader("Content-Type", types[name]);
                res.end(content);
            });
        },
    };
}
