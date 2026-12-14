import fs from "node:fs";
import { resolve } from "node:path";
import { themeDefaultsScss } from "@inbo/vbp-branding/theme";

/**
 * The sass defaults of the colour theme (default colours, neutral colours per
 * mode, logo colours) come from @inbo/vbp-branding/theme, the one definition
 * of the theme for the portal and the Mantine apps. Written to
 * src/portal/vbp-style/_theme-defaults.scss (not in git, imported by
 * variables.scss) when the vite config loads, so before any sass compiles:
 * the build, the dev server, the tests and the Bootstrap builds of
 * theme-bridge.ts.
 */
export const THEME_DEFAULTS_FILE = resolve(
    __dirname,
    "src/portal/vbp-style/_theme-defaults.scss",
);

export function writeThemeDefaults(): void {
    const scss = themeDefaultsScss();
    let current: string | undefined;
    try {
        current = fs.readFileSync(THEME_DEFAULTS_FILE, "utf-8");
    } catch {
        // Not written yet
    }
    if (current !== scss) {
        fs.writeFileSync(THEME_DEFAULTS_FILE, scss);
    }
}
