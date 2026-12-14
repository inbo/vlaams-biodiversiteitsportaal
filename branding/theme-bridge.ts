import path from "node:path";
import { pathToFileURL } from "node:url";
import postcss, {
    type AtRule,
    type Declaration,
    type Node,
    type Root,
    type Rule,
} from "postcss";
import * as sass from "sass-embedded";

/**
 * Makes a compiled Bootstrap stylesheet follow the VBP colour theme at runtime.
 *
 * Bootstrap 3 (and a large part of Bootstrap 5) bakes the brand colours into
 * the compiled css: `.btn-primary:hover { background-color: darken($brand-primary, 10%) }`
 * ends up as a fixed colour. To make those follow the `--vbp-*` css variables
 * (see @inbo/vbp-branding/theme) the stylesheet is compiled once with the default
 * colours and once per theme colour with that colour replaced by a sentinel.
 * Every declaration that changes with a sentinel depends on that colour, and
 * comparing both values tells how it is derived from it (the colour itself, a
 * mix with another colour, a lightness shift, with or without transparency).
 * The declaration is then rewritten to a css expression on the variable, e.g.
 * `hsl(from var(--vbp-primary) h s calc(l - 10))`, which gives the very same
 * colour for the default theme.
 *
 * Bootstrap 5 also picks black or white text for a colour (color-contrast).
 * Those choices are found with a second, light, sentinel and are rewritten to
 * the matching `--vbp-on-*` variable.
 *
 * Declarations that depend on a colour but cannot be expressed in css (rgb
 * triplets of derived colours, colours inside data urls) keep their default
 * value. They have to be acknowledged in `allowFixed`, anything else fails the
 * build, so a Bootstrap upgrade cannot silently break theming.
 */

export interface ThemeColor {
    /** Sass variable holding the default value, overridden with !default */
    sassVariable: string;
    /** Css variable the colour is read from at runtime, without `--` */
    cssVariable: string;
    /** Default colour, as set in variables.scss */
    defaultValue: string;
    /**
     * Colour that differs from the default in every channel, with about the
     * same lightness and the same text contrast choice (white or black)
     */
    sentinel: string;
    /**
     * Only when Bootstrap derives a text colour from this colour with
     * color-contrast: a colour that gets the opposite text colour, and the
     * css variable (without `--`) holding the runtime text colour.
     */
    contrast?: { sentinel: string; cssVariable: string };
}

export interface ThemedCompileOptions {
    /** Scss entry file */
    entry: string;
    colors: ThemeColor[];
    loadPaths?: string[];
    style?: "expanded" | "compressed";
    /**
     * Declarations (`<selector> { <property> }`) that may keep their default
     * colour although they depend on a theme colour.
     */
    allowFixed?: RegExp[];
    importers?: sass.Importer<"async">[];
    /**
     * Scss put before the entry (after the theme colours), e.g. an import of
     * the dark mode variables. Relative to the entry.
     */
    prelude?: string;
}

export interface ThemedCompileResult {
    css: string;
    themed: number;
    fixed: string[];
}

const SASS_OPTIONS: sass.StringOptions<"async"> = {
    quietDeps: true,
    silenceDeprecations: ["color-functions", "global-builtin", "import"],
};

export async function compileThemed(
    options: ThemedCompileOptions,
): Promise<ThemedCompileResult> {
    const { entry, colors } = options;

    const compile = async (overrides: Record<string, string>) => {
        const prefix = [
            ...colors.map(
                (color) =>
                    `${color.sassVariable}: ${overrides[color.sassVariable] ?? color.defaultValue};`,
            ),
            options.prelude ?? "",
        ].join("\n");
        const result = await sass.compileStringAsync(
            `${prefix}\n@import ${JSON.stringify(path.basename(entry))};\n`,
            {
                ...SASS_OPTIONS,
                // A file next to the entry, to resolve its relative imports
                url: pathToFileURL(
                    path.resolve(path.dirname(entry), "__themed-entry.scss"),
                ),
                loadPaths: options.loadPaths,
                importers: options.importers,
                style: "expanded",
            },
        );
        return postcss.parse(result.css);
    };

    const base = await compile({});
    const variants = await Promise.all(
        colors.map(async (color) => ({
            color,
            sentinel: await compile({ [color.sassVariable]: color.sentinel }),
            contrast: color.contrast
                ? await compile({
                      [color.sassVariable]: color.contrast.sentinel,
                  })
                : undefined,
        })),
    );

    const baseDecls = declarations(base);
    const variantDecls = variants.map((variant) => ({
        color: variant.color,
        sentinel: alignedDeclarations(baseDecls, variant.sentinel),
        contrast: variant.contrast
            ? alignedDeclarations(baseDecls, variant.contrast)
            : undefined,
    }));

    let themed = 0;
    const fixed: string[] = [];
    const errors: string[] = [];

    baseDecls.forEach((decl, i) => {
        // The defaults of the theme variables themselves
        if (decl.prop.startsWith("--vbp-")) {
            return;
        }
        const label = `${selectorOf(decl)} { ${decl.prop} }`;

        const changedBy = variantDecls.filter(
            (variant) => variant.sentinel[i].value !== decl.value,
        );
        if (changedBy.length > 1) {
            errors.push(
                `${label} depends on several theme colours: ${changedBy.map((v) => v.color.cssVariable).join(", ")}`,
            );
            return;
        }

        let value: string | undefined;
        if (changedBy.length === 1) {
            const { color, sentinel } = changedBy[0];
            value = themeValue(decl.value, sentinel[i].value, color);
        } else {
            const flippedBy = variantDecls.filter(
                (variant) =>
                    variant.contrast && variant.contrast[i].value !== decl.value,
            );
            if (flippedBy.length === 0) {
                return;
            }
            const { color, contrast } = flippedBy[0];
            if (
                flippedBy.length === 1 &&
                isBlackOrWhite(decl.value) &&
                isBlackOrWhite(contrast![i].value)
            ) {
                value = `var(--${color.contrast!.cssVariable})`;
            } else {
                // Choices made by Bootstrap for light colours (tint instead of
                // shade on hover, ...): the theme keeps the dark colour logic.
                return;
            }
        }

        if (value === undefined) {
            if (options.allowFixed?.some((pattern) => pattern.test(label))) {
                fixed.push(label);
            } else {
                errors.push(
                    `${label}: cannot express "${decl.value}" in terms of the theme colours`,
                );
            }
            return;
        }

        decl.value = value;
        themed++;
    });

    if (errors.length > 0) {
        throw new Error(
            `Theming ${entry} failed, extend the theme colours or allowFixed in the build:\n  ${errors.join("\n  ")}`,
        );
    }

    let css = base.toString();
    if (options.style === "compressed") {
        css = (
            await sass.compileStringAsync(css, {
                ...SASS_OPTIONS,
                style: "compressed",
            })
        ).css;
    }
    return { css, themed, fixed };
}

function declarations(root: Root): Declaration[] {
    const result: Declaration[] = [];
    root.walkDecls((decl) => {
        result.push(decl);
    });
    return result;
}

function alignedDeclarations(base: Declaration[], root: Root): Declaration[] {
    const result = declarations(root);
    if (
        result.length !== base.length ||
        result.some((decl, i) => decl.prop !== base[i].prop)
    ) {
        throw new Error(
            "Stylesheet structure changes with the theme colours, the theme cannot be derived by comparing them",
        );
    }
    return result;
}

function selectorOf(decl: Declaration): string {
    const parts: string[] = [];
    for (let node: Node | undefined = decl.parent; node; node = node.parent) {
        if (node.type === "rule") {
            parts.unshift((node as Rule).selector.replace(/\s+/g, " "));
        } else if (node.type === "atrule") {
            const atRule = node as AtRule;
            parts.unshift(`@${atRule.name} ${atRule.params}`);
        }
    }
    return parts.join(" ");
}

// Colours as sass writes them, rgb percentages included. Bootstrap 5 writes
// RGBA(r, g, b, var(--opacity)) for links, its alpha is kept as is.
const COLOR_REGEX =
    /#[0-9a-f]{3,8}\b|\b(?:rgba?|RGBA?)\((?:[^()]|\([^()]*\))*\)|\bhsla?\([^()]*\)|\b(?:white|black|transparent)\b/g;
const TRIPLET_REGEX = /^\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*$/;

export interface Rgba {
    r: number;
    g: number;
    b: number;
    /** Numeric alpha, or the css expression kept from the source */
    a: number | string;
}

/**
 * The value of `actual` (default theme) rewritten in terms of the theme
 * colour, verified against `sentinelValue` (sentinel theme). Undefined when it
 * cannot be expressed.
 */
export function themeValue(
    actual: string,
    sentinelValue: string,
    color: ThemeColor,
): string | undefined {
    const from = parseColor(color.defaultValue)!;
    const to = parseColor(color.sentinel)!;

    // Bootstrap 5 rgb triplets: --bs-primary-rgb: 192, 67, 132
    const triplet = actual.match(TRIPLET_REGEX);
    if (triplet) {
        const value = {
            r: +triplet[1],
            g: +triplet[2],
            b: +triplet[3],
            a: 1,
        };
        return close(value, from)
            ? `var(--${color.cssVariable}-rgb)`
            : undefined;
    }

    const actualColors = [...actual.matchAll(COLOR_REGEX)];
    const sentinelColors = [...sentinelValue.matchAll(COLOR_REGEX)];
    if (
        actualColors.length !== sentinelColors.length ||
        actual.replace(COLOR_REGEX, "") !==
            sentinelValue.replace(COLOR_REGEX, "")
    ) {
        return undefined;
    }

    let failed = false;
    let result = "";
    let last = 0;
    actualColors.forEach((match, i) => {
        result += actual.slice(last, match.index);
        last = match.index! + match[0].length;
        if (match[0] === sentinelColors[i][0]) {
            result += match[0];
            return;
        }
        const expression = deriveExpression(
            parseColor(match[0]),
            parseColor(sentinelColors[i][0]),
            from,
            to,
            `var(--${color.cssVariable})`,
        );
        if (expression === undefined) {
            failed = true;
        } else {
            result += expression;
        }
    });
    result += actual.slice(last);
    return failed ? undefined : result;
}

/**
 * A css expression on `variable` that gives `actual` for colour `from` and
 * `sentinel` for colour `to`.
 */
export function deriveExpression(
    actual: Rgba | undefined,
    sentinel: Rgba | undefined,
    from: Rgba,
    to: Rgba,
    variable: string,
): string | undefined {
    if (!actual || !sentinel || actual.a !== sentinel.a) {
        return undefined;
    }

    const opaque =
        deriveMix(actual, sentinel, from, to, variable) ??
        deriveLightness(actual, sentinel, from, to, variable);
    if (opaque === undefined) {
        return undefined;
    }
    if (actual.a === 1) {
        return opaque;
    }
    return `rgb(from ${opaque} r g b / ${actual.a})`;
}

// Tolerance on 0-255 channels, sass rounds to 10 decimals but sentinels are
// given as whole numbers
const TOLERANCE = 0.75;

function close(a: Rgba, b: Rgba, tolerance = TOLERANCE): boolean {
    return (
        Math.abs(a.r - b.r) <= tolerance &&
        Math.abs(a.g - b.g) <= tolerance &&
        Math.abs(a.b - b.b) <= tolerance
    );
}

const CHANNELS = ["r", "g", "b"] as const;

/**
 * actual = mix(colour, other, weight), the sass mix and Bootstrap's
 * tint-color / shade-color: a linear blend with a fixed colour.
 */
function deriveMix(
    actual: Rgba,
    sentinel: Rgba,
    from: Rgba,
    to: Rgba,
    variable: string,
): string | undefined {
    if (close(actual, from)) {
        return close(sentinel, to) ? variable : undefined;
    }

    // The channel that differs most between both colours gives the weight
    const channel = CHANNELS.reduce((best, c) =>
        Math.abs(from[c] - to[c]) > Math.abs(from[best] - to[best]) ? c : best,
    );
    const weight = (actual[channel] - sentinel[channel]) / (from[channel] - to[channel]);
    if (weight <= 0.001 || weight >= 0.999) {
        return undefined;
    }

    const other = Object.fromEntries(
        CHANNELS.map((c) => [c, (actual[c] - weight * from[c]) / (1 - weight)]),
    ) as Record<(typeof CHANNELS)[number], number>;
    for (const c of CHANNELS) {
        if (other[c] < -TOLERANCE || other[c] > 255 + TOLERANCE) {
            return undefined;
        }
        if (
            Math.abs(weight * from[c] + (1 - weight) * other[c] - actual[c]) > TOLERANCE ||
            Math.abs(weight * to[c] + (1 - weight) * other[c] - sentinel[c]) > TOLERANCE
        ) {
            return undefined;
        }
    }

    const otherColor = { r: other.r, g: other.g, b: other.b, a: 1 };
    const otherCss = close(otherColor, { r: 255, g: 255, b: 255, a: 1 }, 1.5)
        ? "white"
        : close(otherColor, { r: 0, g: 0, b: 0, a: 1 }, 1.5)
          ? "black"
          : `rgb(${CHANNELS.map((c) => round(Math.min(255, Math.max(0, other[c])), 2)).join(" ")})`;
    return `color-mix(in srgb, ${variable} ${round(weight * 100, 3)}%, ${otherCss})`;
}

/** actual = lighten / darken(colour, amount): a shift of the hsl lightness */
function deriveLightness(
    actual: Rgba,
    sentinel: Rgba,
    from: Rgba,
    to: Rgba,
    variable: string,
): string | undefined {
    const shift = toHsl(actual).l - toHsl(from).l;
    const shifted = (color: Rgba) => {
        const hsl = toHsl(color);
        return fromHsl(hsl.h, hsl.s, Math.min(100, Math.max(0, hsl.l + shift)));
    };
    if (!close(shifted(from), actual) || !close(shifted(to), sentinel)) {
        return undefined;
    }
    const amount = round(Math.abs(shift), 4);
    return `hsl(from ${variable} h s calc(l ${shift < 0 ? "-" : "+"} ${amount}))`;
}

function round(value: number, decimals: number): number {
    return parseFloat(value.toFixed(decimals));
}

function isBlackOrWhite(value: string): boolean {
    const color = parseColor(value.trim());
    return (
        color !== undefined &&
        color.a === 1 &&
        (close(color, { r: 0, g: 0, b: 0, a: 1 }) ||
            close(color, { r: 255, g: 255, b: 255, a: 1 }))
    );
}

export function parseColor(value: string): Rgba | undefined {
    const text = value.trim();
    const named: Record<string, Rgba> = {
        white: { r: 255, g: 255, b: 255, a: 1 },
        black: { r: 0, g: 0, b: 0, a: 1 },
        transparent: { r: 0, g: 0, b: 0, a: 0 },
    };
    if (text in named) {
        return named[text];
    }

    const hex = text.match(/^#([0-9a-f]{3,8})$/i);
    if (hex) {
        let digits = hex[1];
        if (digits.length === 3 || digits.length === 4) {
            digits = [...digits].map((d) => d + d).join("");
        }
        if (digits.length !== 6 && digits.length !== 8) {
            return undefined;
        }
        const channel = (i: number) => parseInt(digits.slice(i, i + 2), 16);
        return {
            r: channel(0),
            g: channel(2),
            b: channel(4),
            a: digits.length === 8 ? round(channel(6) / 255, 4) : 1,
        };
    }

    const rgb = text.match(/^rgba?\((.*)\)$/i);
    if (rgb) {
        const parts = splitArguments(rgb[1]);
        if (parts.length < 3 || parts.length > 4) {
            return undefined;
        }
        const channel = (part: string) =>
            part.endsWith("%") ? (parseFloat(part) * 255) / 100 : parseFloat(part);
        const [r, g, b] = parts.slice(0, 3).map(channel);
        if ([r, g, b].some(Number.isNaN)) {
            return undefined;
        }
        let a: number | string = 1;
        if (parts[3] !== undefined) {
            const alpha = parts[3].endsWith("%")
                ? parseFloat(parts[3]) / 100
                : Number(parts[3]);
            a = Number.isNaN(alpha) ? parts[3] : alpha;
        }
        return { r, g, b, a };
    }

    return undefined;
}

/** Splits on commas, slashes and spaces outside of nested parentheses */
function splitArguments(text: string): string[] {
    const parts: string[] = [];
    let depth = 0;
    let current = "";
    for (const char of text) {
        if (char === "(") depth++;
        if (char === ")") depth--;
        if (depth === 0 && /[\s,/]/.test(char)) {
            if (current) parts.push(current);
            current = "";
        } else {
            current += char;
        }
    }
    if (current) parts.push(current);
    return parts;
}

function toHsl({ r, g, b }: Rgba): { h: number; s: number; l: number } {
    const [rn, gn, bn] = [r / 255, g / 255, b / 255];
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const l = (max + min) / 2;
    if (max === min) {
        return { h: 0, s: 0, l: l * 100 };
    }
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h: number;
    if (max === rn) {
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
    } else if (max === gn) {
        h = (bn - rn) / d + 2;
    } else {
        h = (rn - gn) / d + 4;
    }
    return { h: h * 60, s: s * 100, l: l * 100 };
}

function fromHsl(h: number, s: number, l: number): Rgba {
    const sn = s / 100;
    const ln = l / 100;
    const k = (n: number) => (n + h / 30) % 12;
    const a = sn * Math.min(ln, 1 - ln);
    const f = (n: number) =>
        ln - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return { r: f(0) * 255, g: f(8) * 255, b: f(4) * 255, a: 1 };
}
