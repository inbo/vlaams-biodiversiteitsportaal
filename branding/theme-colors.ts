import { defaultVariables } from "@inbo/vbp-branding/theme";
import type { ThemeColor } from "./theme-bridge";

// The default theme colours, from @inbo/vbp-branding/theme (as in the
// generated src/portal/vbp-style/_theme-defaults.scss)
const DEFAULTS = defaultVariables("light");

/**
 * The theme colours as the Bootstrap builds see them, for theme-bridge.ts.
 *
 * Sentinels differ from the default in (almost) every channel, keep about its
 * hsl lightness (so lighten/darken do not clip) and keep the white text of the
 * default (so Bootstrap 5 makes the same contrast choices). Contrast sentinels
 * are light colours, that get black text.
 */
const primary: ThemeColor = {
    sassVariable: "$inbo-default-primary",
    cssVariable: "vbp-primary",
    defaultValue: DEFAULTS["--vbp-primary"],
    sentinel: "rgb(40, 60, 215)",
};
const secondary: ThemeColor = {
    sassVariable: "$inbo-default-secondary",
    cssVariable: "vbp-secondary",
    defaultValue: DEFAULTS["--vbp-secondary"],
    sentinel: "rgb(150, 53, 97)",
};
const link: ThemeColor = {
    sassVariable: "$inbo-default-link",
    cssVariable: "vbp-link",
    defaultValue: DEFAULTS["--vbp-link"],
    sentinel: "rgb(30, 120, 200)",
};
const linkHover: ThemeColor = {
    sassVariable: "$inbo-default-link-hover",
    cssVariable: "vbp-link-hover",
    defaultValue: DEFAULTS["--vbp-link-hover"],
    sentinel: "rgb(150, 97, 53)",
};

const onPrimary: ThemeColor = {
    sassVariable: "$inbo-default-on-primary",
    cssVariable: "vbp-on-primary",
    defaultValue: DEFAULTS["--vbp-on-primary"],
    sentinel: "rgb(200, 220, 240)",
};

/** Bootstrap 3 has a sass variable for each text colour on primary / secondary */
export const BOOTSTRAP3_THEME_COLORS: ThemeColor[] = [
    primary,
    secondary,
    link,
    linkHover,
    onPrimary,
    {
        sassVariable: "$inbo-default-on-secondary",
        cssVariable: "vbp-on-secondary",
        defaultValue: DEFAULTS["--vbp-on-secondary"],
        sentinel: "rgb(240, 200, 220)",
    },
];

/** Bootstrap 5 picks the text colours itself (color-contrast) */
export const BOOTSTRAP5_THEME_COLORS: ThemeColor[] = [
    {
        ...primary,
        contrast: { sentinel: "rgb(250, 220, 120)", cssVariable: "vbp-on-primary" },
    },
    {
        ...secondary,
        contrast: { sentinel: "rgb(140, 220, 250)", cssVariable: "vbp-on-secondary" },
    },
    link,
    linkHover,
    // $component-active-color, text on active components
    onPrimary,
];

/**
 * Set on the html element in dark mode by the init script (@inbo/vbp-branding/theme), same
 * as $vbp-dark-selector in src/portal/vbp-style/variables.scss
 */
export const DARK_SELECTOR = '[data-vbp-mode="dark"]';
