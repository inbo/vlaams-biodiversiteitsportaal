/**
 * The colours of the VBP theme. Each one is a css variable (`--vbp-<name>`)
 * on :root, which the VBP styles, the Bootstrap 3 and 5 bundles (see
 * theme-bridge.ts) and other front ends read. Defaults are set in
 * src/portal/vbp-style/_theme-tokens.scss, a user's choice is applied on top
 * of them by src/partials/theme-init.html.
 *
 * Variables per colour:
 * - `--vbp-<name>`: the colour
 * - `--vbp-<name>-rgb`: its channels as `r, g, b`, for Bootstrap 5's rgba(var(--bs-*-rgb), alpha)
 * - `--vbp-on-<name>` (primary and secondary only): black or white, for text on the colour
 */

export const THEME_COLORS = ["primary", "secondary", "link", "link-hover"] as const;
export type ThemeColorName = (typeof THEME_COLORS)[number];
export type ThemeColors = Record<ThemeColorName, string>;

/** Colours with a text colour (`--vbp-on-<name>`) */
export const BACKGROUND_COLORS: readonly ThemeColorName[] = ["primary", "secondary"];

/** INBO house style, keep in sync with src/portal/vbp-style/variables.scss */
export const DEFAULT_COLORS: ThemeColors = {
    primary: "#c04384",
    secondary: "#356196",
    link: "#c04384",
    "link-hover": "#356196",
};

export interface ThemePreset {
    /** Also the i18n key suffix: theme.preset.<id> */
    id: string;
    /** Dutch name, until i18next replaces it */
    label: string;
    colors: ThemeColors;
}

export const PRESETS: ThemePreset[] = [
    { id: "inbo", label: "INBO (standaard)", colors: DEFAULT_COLORS },
    {
        id: "forest",
        label: "Bos",
        colors: {
            primary: "#2e7d32",
            secondary: "#5d4037",
            link: "#2e7d32",
            "link-hover": "#1b5e20",
        },
    },
    {
        id: "sea",
        label: "Zee",
        colors: {
            primary: "#00639a",
            secondary: "#00695c",
            link: "#00639a",
            "link-hover": "#00456b",
        },
    },
    {
        id: "heath",
        label: "Heide",
        colors: {
            primary: "#6a3d9a",
            secondary: "#8e3b5e",
            link: "#6a3d9a",
            "link-hover": "#8e3b5e",
        },
    },
    {
        // Okabe-Ito colours, distinguishable with colour vision deficiencies
        id: "colorblind",
        label: "Kleurenblindvriendelijk",
        colors: {
            primary: "#0072b2",
            secondary: "#d55e00",
            link: "#0072b2",
            "link-hover": "#9e4600",
        },
    },
    {
        id: "high-contrast",
        label: "Hoog contrast",
        colors: {
            primary: "#000000",
            secondary: "#1a1a1a",
            link: "#0000ee",
            "link-hover": "#551a8b",
        },
    },
];

export interface Rgb {
    r: number;
    g: number;
    b: number;
}

export const WHITE: Rgb = { r: 255, g: 255, b: 255 };
export const BLACK: Rgb = { r: 0, g: 0, b: 0 };

export function parseHex(hex: string): Rgb | undefined {
    const match = hex.trim().match(/^#?([0-9a-f]{6}|[0-9a-f]{3})$/i);
    if (!match) {
        return undefined;
    }
    let digits = match[1];
    if (digits.length === 3) {
        digits = [...digits].map((d) => d + d).join("");
    }
    return {
        r: parseInt(digits.slice(0, 2), 16),
        g: parseInt(digits.slice(2, 4), 16),
        b: parseInt(digits.slice(4, 6), 16),
    };
}

export function toHex({ r, g, b }: Rgb): string {
    return `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;
}

/** Normalised #rrggbb, undefined for anything else */
export function normalizeHex(value: string): string | undefined {
    const rgb = parseHex(value);
    return rgb && toHex(rgb);
}

/** WCAG relative luminance */
export function luminance({ r, g, b }: Rgb): number {
    const channel = (c: number) => {
        const s = c / 255;
        return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG contrast ratio, 1 to 21 */
export function contrastRatio(a: Rgb, b: Rgb): number {
    const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (l1 + 0.05) / (l2 + 0.05);
}


/** WCAG AA for normal text, also Bootstrap 5's $min-contrast-ratio */
export const MIN_CONTRAST = 4.5;

/**
 * WCAG AA for large text and interface components: primary and secondary
 * are also used as text and borders on the white page (titles, banner)
 */
export const MIN_CONTRAST_LARGE = 3;

/**
 * Text colour on a background, chosen like Bootstrap 5's color-contrast():
 * white when it has enough contrast, else whichever has the most.
 */
export function textColorOn(background: Rgb): Rgb {
    if (contrastRatio(background, WHITE) >= MIN_CONTRAST) {
        return WHITE;
    }
    return contrastRatio(background, BLACK) >= contrastRatio(background, WHITE)
        ? BLACK
        : WHITE;
}

export function mix(a: Rgb, b: Rgb, weightOfA: number): Rgb {
    const channel = (x: number, y: number) => x * weightOfA + y * (1 - weightOfA);
    return { r: channel(a.r, b.r), g: channel(a.g, b.g), b: channel(a.b, b.b) };
}

/**
 * The bird of the logo, a shade of the flower colour: darker like in the
 * default logo (#873a62 on #c04684), lighter when the colour is too dark to
 * see a darker shade on it.
 */
export function logoBirdColor(flower: Rgb): Rgb {
    return luminance(flower) < 0.04 ? mix(flower, WHITE, 0.55) : mix(flower, BLACK, 0.7);
}

/** The css variables for a set of colours */
export function themeVariables(colors: ThemeColors): Record<string, string> {
    const variables: Record<string, string> = {};
    const rgbs = {} as Record<ThemeColorName, Rgb>;
    for (const name of THEME_COLORS) {
        const rgb = parseHex(colors[name]) ?? parseHex(DEFAULT_COLORS[name])!;
        rgbs[name] = rgb;
        variables[`--vbp-${name}`] = toHex(rgb);
        variables[`--vbp-${name}-rgb`] = `${rgb.r}, ${rgb.g}, ${rgb.b}`;
        if (BACKGROUND_COLORS.includes(name)) {
            variables[`--vbp-on-${name}`] = toHex(textColorOn(rgb));
        }
    }
    // The logo, see vbp-logo-colors in src/portal/vbp-style/variables.scss
    variables["--vbp-logo-body"] = toHex(rgbs.primary);
    variables["--vbp-logo-base"] = toHex(logoBirdColor(rgbs.primary));
    variables["--vbp-logo-hover-body"] = toHex(rgbs.secondary);
    return variables;
}

export function sameColors(a: ThemeColors, b: ThemeColors): boolean {
    return THEME_COLORS.every(
        (name) => normalizeHex(a[name]) === normalizeHex(b[name]),
    );
}
