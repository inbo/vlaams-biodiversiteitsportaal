import { renderModeSwitch } from "./mode-switch";
import { loadSettings, onSystemModeChange, resolveMode, saveSettings } from "@inbo/vbp-branding/theme";
import { PRESETS, presetColors } from "@inbo/vbp-branding/theme";

/**
 * Bar on the theme preview pages (Bootstrap 3: /my-profile/colors-preview.html,
 * Bootstrap 5: /bs5/colors-preview.html) to switch between the presets and
 * the other preview, and between light and dark mode. Framework neutral: it
 * is loaded by both bundles.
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
    const settings = loadSettings();
    return settings[resolveMode(settings.mode)].preset ?? CUSTOM;
}

// Framework neutral styles, the bar looks the same in both bundles
const STYLES = `
#theme-preview-bar {
    display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px;
    margin: 16px 0; padding: 12px 16px;
    border: 1px solid var(--vbp-border); border-radius: 6px;
    background: var(--vbp-surface-alt); color: var(--vbp-body-color);
}
#theme-preview-bar .theme-preview-title { font-weight: bold; }
#theme-preview-bar .theme-preview-presets,
#theme-preview-bar .theme-preview-modes { display: flex; flex-wrap: wrap; gap: 8px; }
#theme-preview-bar .theme-preview-preset {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 4px 10px; border: 2px solid var(--vbp-border); border-radius: 16px;
    background: var(--vbp-surface); color: var(--vbp-body-color);
    font: inherit; line-height: 1.4; cursor: pointer;
}
#theme-preview-bar .theme-preview-preset:hover { border-color: var(--vbp-muted); }
#theme-preview-bar .theme-preview-preset[aria-pressed="true"],
#theme-preview-bar .theme-preview-preset[aria-checked="true"] {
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
    const swatches = new Map<string, HTMLElement[]>();
    const buttons = PRESETS.map((preset) => {
        const button = element("button", {
            type: "button",
            class: "theme-preview-preset",
            "data-preset": preset.id,
        });
        swatches.set(
            preset.id,
            [0, 1].map(() => {
                const swatch = element("span", {
                    class: "theme-preview-swatch",
                    "aria-hidden": "true",
                });
                button.append(swatch);
                return swatch;
            }),
        );
        button.append(
            element(
                "span",
                { "data-i18n": `theme.preset.${preset.id}` },
                preset.label,
            ),
        );
        // A preset sets the colours of both modes
        button.addEventListener("click", () => {
            saveSettings({
                ...loadSettings(),
                light: { preset: preset.id, colors: { ...preset.colors } },
                dark: { preset: preset.id, colors: { ...preset.dark } },
            });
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

    const modes = element("div", {
        class: "theme-preview-modes",
        "aria-label": "Weergave",
        "data-i18n": "[aria-label]theme.mode.title",
    });
    renderModeSwitch(modes, {
        buttonClass: "theme-preview-preset",
        onChange: () => sync(),
    });

    const sync = () => {
        const settings = loadSettings();
        const mode = resolveMode(settings.mode);
        const current = currentPreset();
        for (const button of buttons) {
            button.setAttribute(
                "aria-pressed",
                String(button.dataset.preset === current),
            );
            const preset = PRESETS.find((p) => p.id === button.dataset.preset)!;
            const colors = presetColors(preset, mode);
            swatches.get(preset.id)!.forEach((swatch, i) => {
                swatch.style.backgroundColor = i === 0 ? colors.primary : colors.secondary;
            });
        }
        custom.hidden = current !== CUSTOM;
    };
    sync();
    // The theme may change in another tab, the mode with the device
    window.addEventListener("storage", sync);
    onSystemModeChange(sync);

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

    bar.append(title, modes, presets, links);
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
