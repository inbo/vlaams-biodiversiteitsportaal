import {
    DEFAULT_COLORS,
    normalizeHex,
    PRESETS,
    THEME_COLORS,
    themeVariables,
    type ThemeColors,
} from "./tokens";

/**
 * The colour theme chosen by the user, kept in the browser (localStorage).
 * All VBP pages share the origin, so the choice applies to every service.
 *
 * The css variables are stored along with the colours, so the inline script
 * in src/partials/theme-init.html only has to set them, before the page
 * renders. Keep the key and format in sync with that script.
 */
export const STORAGE_KEY = "vbp-theme";
const VERSION = 1;

export interface StoredTheme {
    version: typeof VERSION;
    /** Id of the preset the colours come from, null when edited */
    preset: string | null;
    colors: ThemeColors;
    variables: Record<string, string>;
}

export function loadTheme(): StoredTheme | null {
    try {
        const theme = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
        if (theme?.version !== VERSION || typeof theme.colors !== "object") {
            return null;
        }
        const colors = Object.fromEntries(
            THEME_COLORS.map((name) => [
                name,
                normalizeHex(String(theme.colors[name])) ?? DEFAULT_COLORS[name],
            ]),
        ) as ThemeColors;
        return {
            version: VERSION,
            preset: PRESETS.some((p) => p.id === theme.preset) ? theme.preset : null,
            colors,
            variables: themeVariables(colors),
        };
    } catch {
        return null;
    }
}

/** Stores and applies a theme, the default theme is stored as no theme */
export function saveTheme(colors: ThemeColors, preset: string | null): void {
    if (preset === PRESETS[0].id) {
        clearTheme();
        return;
    }
    const theme: StoredTheme = {
        version: VERSION,
        preset,
        colors,
        variables: themeVariables(colors),
    };
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(theme));
    } catch {
        // Storage disabled or full: the theme only applies to this page
    }
    applyVariables(theme.variables);
}

export function clearTheme(): void {
    try {
        localStorage.removeItem(STORAGE_KEY);
    } catch {
        // Storage disabled
    }
    applyVariables({});
}

/** Overrides the default theme variables on :root, an empty set restores them */
export function applyVariables(variables: Record<string, string>): void {
    const style = document.documentElement.style;
    for (let i = style.length - 1; i >= 0; i--) {
        if (style[i].startsWith("--vbp-")) {
            style.removeProperty(style[i]);
        }
    }
    for (const [name, value] of Object.entries(variables)) {
        if (name.startsWith("--vbp-")) {
            style.setProperty(name, value);
        }
    }
}
