// @vitest-environment node
/// <reference types="node" />
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import {
    deriveExpression,
    parseColor,
    themeValue,
    type Rgba,
} from "../../theme-bridge";
import {
    BOOTSTRAP3_THEME_COLORS,
    BOOTSTRAP5_THEME_COLORS,
} from "../../theme-colors";
import { PRESETS, textColorOn, themeDefaultsScss } from "@inbo/vbp-branding/theme";
import { THEME_DEFAULTS_FILE } from "../../theme-defaults";

const projectDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const distDir = resolve(projectDir, "dist");
const read = (file: string) => readFileSync(resolve(distDir, file), "utf-8");

const rgb = (r: number, g: number, b: number, a: number | string = 1): Rgba => ({
    r,
    g,
    b,
    a,
});

describe("theme bridge", () => {
    const from = rgb(192, 67, 132);
    const to = rgb(40, 60, 215);
    const variable = "var(--vbp-primary)";

    test("parses the colours sass writes", () => {
        expect(parseColor("rgb(61.0952269354%, 20.4734005156%, 41.5967502539%)")).toMatchObject({
            r: expect.closeTo(155.79, 1),
            g: expect.closeTo(52.21, 1),
            b: expect.closeTo(106.07, 1),
            a: 1,
        });
        expect(parseColor("#fff")).toEqual(rgb(255, 255, 255));
        expect(parseColor("rgba(192, 67, 132, 0.25)")).toEqual(rgb(192, 67, 132, 0.25));
        expect(parseColor("RGBA(154, 54, 106, var(--bs-link-opacity, 1))")).toEqual(
            rgb(154, 54, 106, "var(--bs-link-opacity, 1)"),
        );
    });

    test("the colour itself", () => {
        expect(deriveExpression(from, to, from, to, variable)).toBe(variable);
    });

    test("a mix with black or white (Bootstrap 5 shade-color, tint-color)", () => {
        const mix = (c: Rgba, other: number, weight: number) =>
            rgb(
                c.r * weight + other * (1 - weight),
                c.g * weight + other * (1 - weight),
                c.b * weight + other * (1 - weight),
            );
        expect(deriveExpression(mix(from, 0, 0.8), mix(to, 0, 0.8), from, to, variable)).toBe(
            "color-mix(in srgb, var(--vbp-primary) 80%, black)",
        );
        expect(
            deriveExpression(mix(from, 255, 0.2), mix(to, 255, 0.2), from, to, variable),
        ).toBe("color-mix(in srgb, var(--vbp-primary) 20%, white)");
    });

    test("a lightness shift (sass darken, lighten)", () => {
        // darken(rgb(192, 67, 132), 10%) and darken(rgb(40, 60, 215), 10%)
        expect(
            deriveExpression(
                parseColor("rgb(61.0952269354%, 20.4734005156%, 41.5967502539%)"),
                parseColor("rgb(20%, 18.823529%, 67.45098%)"),
                from,
                to,
                variable,
            ),
        ).toBeUndefined(); // sentinel value off: not verified
        expect(
            deriveExpression(
                parseColor("rgb(61.0952269354%, 20.4734005156%, 41.5967502539%)"),
                parseColor("rgb(12.54902%, 18.823529%, 67.45098%)"),
                from,
                to,
                variable,
            ),
        ).toBe("hsl(from var(--vbp-primary) h s calc(l - 10))");
    });

    test("transparency is kept", () => {
        expect(
            deriveExpression(
                rgb(192, 67, 132, 0.25),
                rgb(40, 60, 215, 0.25),
                from,
                to,
                variable,
            ),
        ).toBe("rgb(from var(--vbp-primary) r g b / 0.25)");
    });

    test("colours inside a value, and rgb triplets", () => {
        const color = BOOTSTRAP5_THEME_COLORS[0];
        expect(
            themeValue(
                "0 0 0 1px #fff, 0 0 0 0.25rem rgba(192, 67, 132, 0.25)",
                "0 0 0 1px #fff, 0 0 0 0.25rem rgba(40, 60, 215, 0.25)",
                color,
            ),
        ).toBe(
            "0 0 0 1px #fff, 0 0 0 0.25rem rgb(from var(--vbp-primary) r g b / 0.25)",
        );
        expect(themeValue("192, 67, 132", "40, 60, 215", color)).toBe(
            "var(--vbp-primary-rgb)",
        );
        // A derived triplet cannot be expressed
        expect(themeValue("201, 95, 150", "57, 112, 163", color)).toBeUndefined();
    });

    test("unrelated colours are not explained", () => {
        expect(
            deriveExpression(rgb(10, 200, 30), rgb(200, 10, 30), from, to, variable),
        ).toBeUndefined();
    });

    test("sentinels keep the default text colour choice", () => {
        for (const color of [...BOOTSTRAP3_THEME_COLORS, ...BOOTSTRAP5_THEME_COLORS]) {
            if (color.cssVariable.startsWith("vbp-on-")) {
                continue;
            }
            const toRgb = (value: string) => {
                const c = parseColor(value)!;
                return { r: c.r, g: c.g, b: c.b };
            };
            expect(textColorOn(toRgb(color.sentinel)), color.cssVariable).toEqual(
                textColorOn(toRgb(color.defaultValue)),
            );
            if (color.contrast) {
                expect(textColorOn(toRgb(color.contrast.sentinel))).not.toEqual(
                    textColorOn(toRgb(color.defaultValue)),
                );
            }
        }
    });
});

// The colours themselves are tested in @inbo/vbp-branding (src/theme)
describe("theme colours", () => {
    test("the sass defaults are the ones of @inbo/vbp-branding", () => {
        expect(readFileSync(THEME_DEFAULTS_FILE, "utf-8")).toBe(themeDefaultsScss());
    });

    test("the Bootstrap builds start from the default colours", () => {
        for (const color of BOOTSTRAP3_THEME_COLORS) {
            expect(themeDefaultsScss()).toContain(`${color.sassVariable}: ${color.defaultValue} !default;`);
        }
    });

    test("presets have translations", () => {
        for (const lang of ["nl", "en"]) {
            const locale = JSON.parse(read(`locales/${lang}/common`));
            for (const { id } of PRESETS) {
                expect(locale[`theme.preset.${id}`], `${lang} ${id}`).toBeTruthy();
            }
        }
    });
});

describe("built stylesheets", () => {
    const brandColors =
        /#c04384|#356196|rgb\(192, ?67, ?132\)|rgb\(53, ?97, ?150\)|192, ?67, ?132|53, ?97, ?150/gi;

    test.each([
        "css/bootstrap.min.css",
        "bs5/css/bootstrap.min.css",
        "bs5/css/vbp.min.css",
    ])("%s only has the brand colours as theme defaults", (file) => {
        const css = read(file).replace(/:root\s*\{[^}]*--vbp-[^}]*\}/g, "");
        expect(css.match(brandColors)).toBeNull();
        expect(read(file)).toMatch(/--vbp-primary:\s*(#c04384|rgb\(192, 67, 132\))/i);
    });

    test.each(["head.html", "bs5/head.html", "bs5/head.mustache"])(
        "%s applies the stored theme before rendering",
        (file) => {
            // A classic inline script runs while the head is parsed, before
            // the first render (unlike module scripts, which are deferred)
            const script = read(file).match(/<script>([\s\S]*?)<\/script>/);
            expect(script?.[1]).toContain('localStorage.getItem(KEY)');
            expect(script?.[1]).toContain('"vbp-theme"');
            expect(script?.[1]).toContain('"data-vbp-mode"');
            expect(script?.[1]).toContain('"data-bs-theme"');
        },
    );
});

describe("dark mode stylesheets", () => {
    test("Bootstrap 3 has dark rules, under the mode of the html element", () => {
        const css = read("css/bootstrap.min.css");
        const dark = String.raw`:where\(\[data-vbp-mode=["']?dark["']?\]\) `;
        expect(css).toMatch(new RegExp(`${dark}body\\{color:#dde1e5;background-color:#15181c\\}`));
        expect(css).toMatch(new RegExp(`${dark}\\.panel\\{background-color:#1e2227\\}`));
        // The theme colours keep following the variables in dark mode
        expect(css).not.toMatch(new RegExp(`${dark}\\.btn-primary\\{`));
        // Each dark rule follows the rule it overrides, so the cascade stays
        expect(css).toMatch(
            new RegExp(`\\}\\.list-group-item\\{[^}]*\\}${dark}\\.list-group-item\\{`),
        );
    });

    test("Bootstrap 5 uses its own colour mode, with the theme links", () => {
        const css = read("bs5/css/bootstrap.min.css");
        const dark = css
            .match(/\[data-bs-theme=dark\]\{color-scheme:dark;[^}]*\}/)?.[0]
            .replace(/:\s+/g, ":");
        expect(dark).toContain("--bs-body-bg:#15181c");
        expect(dark).toContain("--bs-link-color:var(--vbp-link)");
        expect(dark).toContain("--bs-link-color-rgb:var(--vbp-link-rgb)");
    });

    test.each(["css/bootstrap.min.css", "bs5/css/bootstrap.min.css"])(
        "%s has the dark neutral colours",
        (file) => {
            const dark = read(file)
                .match(/:root\[data-vbp-mode=["']?dark["']?\]\{[^}]*\}/)?.[0]
                .replace(/:\s+/g, ":");
            expect(dark).toContain("color-scheme:dark");
            expect(dark).toContain("--vbp-body-bg:#15181c");
            expect(dark).toContain("--vbp-primary:#e27aae");
        },
    );
});

describe("theme previews", () => {
    test.each([
        ["my-profile/colors-preview.html", /<script type="module"[^>]*src="\/js\/[^"]+\.js"/],
        ["bs5/colors-preview.html", /<script type="module" src="\/js\/theme-preview\.js"/],
    ])("%s has the preset switcher", (file, script) => {
        const html = read(file);
        expect(html).toContain('id="theme-preview-bar"');
        expect(html).toMatch(script);
    });

    test("the Bootstrap 5 preview uses the Bootstrap 5 bundle", () => {
        expect(read("bs5/colors-preview.html")).toContain('href="/bs5/css/bootstrap.min.css"');
    });
});

describe("logo", () => {
    test.each(["banner.html", "bs5/banner.html", "bs5/banner.mustache"])(
        "%s inlines the svg logo, so it can follow the theme",
        (file) => {
            const banner = read(file);
            expect(banner).toMatch(/<svg[^>]*class="vbp-logo"/);
            expect(banner).toContain('class="logo-body"');
            expect(banner).not.toContain("logo.png");
        },
    );

    test("the default theme keeps the logo colours", () => {
        expect(read("css/aws-rum.min.css")).toMatch(/--vbp-logo-body:\s*#c04684/i);
        expect(read("bs5/css/vbp.min.css")).toMatch(/--vbp-logo-body:\s*#c04684/i);
    });
});

describe("favicon", () => {
    test("favicon.ico is rendered from the logo at several sizes", () => {
        const ico = readFileSync(resolve(distDir, "favicon.ico"));
        expect(ico.readUInt16LE(2)).toBe(1); // icon
        const count = ico.readUInt16LE(4);
        const sizes = Array.from({ length: count }, (_, i) => ico.readUInt8(6 + 16 * i) || 256);
        expect(sizes).toEqual([16, 32, 48, 256]);
        for (let i = 0; i < count; i++) {
            const offset = ico.readUInt32LE(6 + 16 * i + 12);
            // PNG signature
            expect(ico.subarray(offset, offset + 4).toString("latin1")).toBe("\x89PNG");
        }
    });

    test("favicon.svg is the logo with its own colours", () => {
        const svg = read("favicon.svg");
        expect(svg).toMatch(/^<svg/);
        expect(svg).not.toContain("<style>");
        expect(svg).not.toContain("var(");
        expect(svg).toContain('fill="#c04684"');
    });

    test.each(["head.html", "bs5/head.html"])("%s links both favicons", (file) => {
        const head = read(file);
        expect(head).toContain('href="/favicon.ico"');
        expect(head).toContain('href="/favicon.svg" type="image/svg+xml"');
    });
});
