import { clearTheme, loadTheme, saveTheme } from "./theme";
import { PRESETS } from "./tokens";

/**
 * Bar on the theme preview pages (Bootstrap 3: /my-profile/colors-preview.html,
 * Bootstrap 5: /bs5/colors-preview.html) to switch between the presets and
 * the other preview. Framework neutral: it is loaded by both bundles.
 */

const CUSTOM = "custom";

const PREVIEWS = [
    { href: "/my-profile/colors-preview.html", label: "Bootstrap 3" },
    { href: "/bs5/colors-preview.html", label: "Bootstrap 5" },
];

function element<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    attributes: Record<string, string> = {},
    text?: string,
): HTMLElementTagNameMap[K] {
    const result = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes)) {
        result.setAttribute(name, value);
    }
    if (text !== undefined) {
        result.textContent = text;
    }
    return result;
}

function currentPreset(): string {
    const theme = loadTheme();
    return theme ? (theme.preset ?? CUSTOM) : PRESETS[0].id;
}

// Framework neutral styles, the bar looks the same in both bundles
const STYLES = `
#theme-preview-bar {
    display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px;
    margin: 16px 0; padding: 12px 16px;
    border: 1px solid #ddd; border-radius: 6px; background: #f7f7f7;
}
#theme-preview-bar .theme-preview-title { font-weight: bold; }
#theme-preview-bar .theme-preview-presets { display: flex; flex-wrap: wrap; gap: 8px; }
#theme-preview-bar .theme-preview-preset {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 4px 10px; border: 2px solid #ccc; border-radius: 16px;
    background: #fff; color: #333; font: inherit; line-height: 1.4; cursor: pointer;
}
#theme-preview-bar .theme-preview-preset:hover { border-color: #888; }
#theme-preview-bar .theme-preview-preset[aria-pressed="true"] {
    border-color: var(--vbp-primary); box-shadow: 0 0 0 1px var(--vbp-primary);
}
#theme-preview-bar .theme-preview-swatch {
    display: inline-block; width: 12px; height: 12px; border-radius: 50%;
}
#theme-preview-bar .theme-preview-links { display: flex; gap: 12px; margin-left: auto; }
`;

function render(bar: HTMLElement) {
    document.head.append(element("style", {}, STYLES));

    const title = element(
        "span",
        { class: "theme-preview-title", "data-i18n": "theme.title" },
        "Kleurenschema",
    );

    const presets = element("div", {
        class: "theme-preview-presets",
        role: "group",
        "aria-label": "Kleurenschema",
    });
    const buttons = PRESETS.map((preset) => {
        const button = element("button", {
            type: "button",
            class: "theme-preview-preset",
            "data-preset": preset.id,
        });
        for (const color of [preset.colors.primary, preset.colors.secondary]) {
            const swatch = element("span", {
                class: "theme-preview-swatch",
                "aria-hidden": "true",
            });
            swatch.style.backgroundColor = color;
            button.append(swatch);
        }
        button.append(
            element(
                "span",
                { "data-i18n": `theme.preset.${preset.id}` },
                preset.label,
            ),
        );
        button.addEventListener("click", () => {
            if (preset === PRESETS[0]) {
                clearTheme();
            } else {
                saveTheme({ ...preset.colors }, preset.id);
            }
            sync();
        });
        return button;
    });
    const custom = element(
        "span",
        { class: "theme-preview-custom", "data-i18n": "theme.custom" },
        "Eigen kleuren",
    );
    presets.append(...buttons, custom);

    const sync = () => {
        const current = currentPreset();
        for (const button of buttons) {
            button.setAttribute(
                "aria-pressed",
                String(button.dataset.preset === current),
            );
        }
        custom.hidden = current !== CUSTOM;
    };
    sync();
    // The theme may change in another tab
    window.addEventListener("storage", sync);

    const links = element("span", { class: "theme-preview-links" });
    for (const preview of PREVIEWS) {
        const current = window.location.pathname === preview.href;
        links.append(
            element(
                current ? "strong" : "a",
                current ? {} : { href: preview.href },
                preview.label,
            ),
        );
    }
    links.append(
        element(
            "a",
            { href: "/my-profile/colors.html", "data-i18n": "theme.edit" },
            "Kleuren aanpassen",
        ),
    );

    bar.append(title, presets, links);
}

const bar = document.getElementById("theme-preview-bar");
if (bar) {
    render(bar);
}

// The preview only shows the styles: placeholder links do not navigate
document.addEventListener("click", (event) => {
    const link = (event.target as Element).closest?.('a[href="#"]');
    if (link) {
        event.preventDefault();
    }
});
