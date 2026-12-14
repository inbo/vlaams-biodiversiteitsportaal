import {
    clearSettings,
    defaultModeColors,
    loadSettings,
    onSystemModeChange,
    resolveMode,
    saveSettings,
    type ThemeSettings,
} from "@inbo/vbp-branding/theme";
import { renderModeSwitch } from "../theme/mode-switch";
import {
    BACKGROUND_COLORS,
    contrastRatio,
    MIN_CONTRAST,
    MIN_CONTRAST_LARGE,
    normalizeHex,
    pageBackgrounds,
    parseHex,
    PRESETS,
    presetColors,
    sameColors,
    textColorOn,
    THEME_COLORS,
    type Rgb,
    type ThemeColorName,
    type ThemeMode,
} from "@inbo/vbp-branding/theme";

// Dutch labels, replaced by i18next (data-i18n) once the locale is loaded
const COLOR_LABELS: Record<ThemeColorName, string> = {
    primary: "Hoofdkleur",
    secondary: "Tweede kleur",
    link: "Links",
    "link-hover": "Links onder de muis",
};
let settings: ThemeSettings = loadSettings();

/** The mode the page is shown in, whose colours are edited */
const editedMode = (): ThemeMode => resolveMode(settings.mode);

const presetButtons = new Map<string, HTMLButtonElement>();
const presetSwatches = new Map<string, HTMLElement[]>();
const colorInputs = new Map<
    ThemeColorName,
    { picker: HTMLInputElement; text: HTMLInputElement; row: HTMLElement }
>();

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

function renderPresets(container: HTMLElement) {
    for (const preset of PRESETS) {
        const button = element("button", {
            type: "button",
            class: "theme-preset",
            role: "radio",
            "data-preset": preset.id,
        });
        const swatches = element("span", {
            class: "theme-preset-swatches",
            "aria-hidden": "true",
        });
        presetSwatches.set(
            preset.id,
            THEME_COLORS.map((name) => {
                const swatch = element("span", {
                    class: "theme-swatch",
                    "data-color": name,
                });
                swatches.append(swatch);
                return swatch;
            }),
        );
        button.append(
            swatches,
            element(
                "span",
                {
                    class: "theme-preset-name",
                    "data-i18n": `theme.preset.${preset.id}`,
                },
                preset.label,
            ),
        );
        // A preset sets the colours of both modes
        button.addEventListener("click", () => {
            update({
                ...settings,
                light: { preset: preset.id, colors: { ...preset.colors } },
                dark: { preset: preset.id, colors: { ...preset.dark } },
            });
        });
        presetButtons.set(preset.id, button);
        container.append(button);
    }
}

function renderColors(container: HTMLElement) {
    for (const name of THEME_COLORS) {
        const id = `theme-color-${name}`;
        const row = element("div", { class: "theme-color", "data-color": name });

        const label = element(
            "label",
            { for: id, "data-i18n": `theme.color.${name}` },
            COLOR_LABELS[name],
        );
        const picker = element("input", {
            type: "color",
            id,
            class: "theme-color-picker",
        });
        const text = element("input", {
            type: "text",
            class: "form-control theme-color-text",
            maxlength: "7",
            spellcheck: "false",
            autocomplete: "off",
            "aria-label": `${COLOR_LABELS[name]} (hex)`,
            pattern: "#?[0-9a-fA-F]{6}",
        });

        picker.addEventListener("input", () => {
            setColor(name, picker.value);
        });
        text.addEventListener("input", () => {
            const value = normalizeHex(text.value);
            text.parentElement!.classList.toggle("has-error", !value);
            if (value) {
                setColor(name, value, false);
            }
        });
        text.addEventListener("blur", () => {
            text.value = settings[editedMode()].colors[name];
            text.parentElement!.classList.remove("has-error");
        });

        // Background colours carry text, and are text on the page themselves
        const contrast = element("div", { class: "theme-contrast" });
        for (const usage of BACKGROUND_COLORS.includes(name)
            ? ["background", "text"]
            : ["text"]) {
            contrast.append(
                element(
                    "span",
                    {
                        class: "theme-contrast-sample",
                        "data-usage": usage,
                        "aria-hidden": "true",
                    },
                    "Aa",
                ),
                element("span", {
                    class: "theme-contrast-ratio",
                    "data-usage": usage,
                }),
            );
        }
        contrast.append(
            element(
                "span",
                {
                    class: "theme-contrast-warning text-danger hidden",
                    "data-i18n": "theme.low-contrast",
                },
                "Te weinig contrast, tekst is moeilijk leesbaar",
            ),
        );

        const inputs = element("div", { class: "theme-color-inputs" });
        inputs.append(picker, text);
        row.append(label, inputs, contrast);
        container.append(row);
        colorInputs.set(name, { picker, text, row });
    }
}

function setColor(name: ThemeColorName, value: string, updateText = true) {
    const mode = editedMode();
    const colors = { ...settings[mode].colors, [name]: value };
    const preset =
        PRESETS.find((p) => sameColors(presetColors(p, mode), colors))?.id ?? null;
    update({ ...settings, [mode]: { preset, colors } }, updateText);
}

let savedTimeout: number | undefined;

function update(changed: ThemeSettings, updateText = true) {
    settings = changed;
    saveSettings(settings);
    render(updateText);

    const saved = document.getElementById("theme-saved")!;
    saved.classList.remove("hidden");
    window.clearTimeout(savedTimeout);
    savedTimeout = window.setTimeout(() => saved.classList.add("hidden"), 2000);
}

const rgbCss = ({ r, g, b }: Rgb) => `rgb(${r}, ${g}, ${b})`;

function render(updateText = true) {
    const mode = editedMode();
    document.getElementById("theme-colors-mode")!.dataset.mode = mode;

    for (const [id, button] of presetButtons) {
        const active = id === settings[mode].preset;
        button.classList.toggle("active", active);
        button.setAttribute("aria-checked", String(active));
        const preset = PRESETS.find((p) => p.id === id)!;
        presetSwatches.get(id)!.forEach((swatch, i) => {
            swatch.style.backgroundColor = presetColors(preset, mode)[THEME_COLORS[i]];
        });
    }

    // Theme colours are text on the page, panels and wells: check the worst
    const backgrounds = pageBackgrounds(mode).map((hex) => parseHex(hex)!);
    const page = backgrounds[0];
    const worstOn = (foreground: Rgb) =>
        Math.min(...backgrounds.map((bg) => contrastRatio(foreground, bg)));

    for (const [name, { picker, text, row }] of colorInputs) {
        const value = settings[mode].colors[name];
        picker.value = value;
        if (updateText) {
            text.value = value;
        }

        const rgb = parseHex(value)!;
        const usages = BACKGROUND_COLORS.includes(name)
            ? [
                  // Text on the colour (buttons, labels)
                  {
                      usage: "background",
                      foreground: textColorOn(rgb),
                      background: rgb,
                      ratio: contrastRatio(textColorOn(rgb), rgb),
                      minimum: MIN_CONTRAST,
                  },
                  // The colour on the page (titles, banner, borders)
                  {
                      usage: "text",
                      foreground: rgb,
                      background: page,
                      ratio: worstOn(rgb),
                      minimum: MIN_CONTRAST_LARGE,
                  },
              ]
            : [
                  {
                      usage: "text",
                      foreground: rgb,
                      background: page,
                      ratio: worstOn(rgb),
                      minimum: MIN_CONTRAST,
                  },
              ];

        let readable = true;
        for (const { usage, foreground, background, ratio, minimum } of usages) {
            readable &&= ratio >= minimum;
            const sample = row.querySelector<HTMLElement>(
                `.theme-contrast-sample[data-usage="${usage}"]`,
            )!;
            sample.style.color = rgbCss(foreground);
            sample.style.backgroundColor = rgbCss(background);
            row.querySelector(
                `.theme-contrast-ratio[data-usage="${usage}"]`,
            )!.textContent = `${ratio.toFixed(1)}:1`;
        }
        row
            .querySelector(".theme-contrast-warning")!
            .classList.toggle("hidden", readable);
    }
}

const syncModes = renderModeSwitch(document.getElementById("theme-modes")!, {
    buttonClass: "theme-mode",
    onChange: () => {
        settings = loadSettings();
        render();
    },
});
renderPresets(document.getElementById("theme-presets")!);
renderColors(document.getElementById("theme-colors")!);
render();

document.getElementById("theme-reset")!.addEventListener("click", () => {
    // The colours of the mode shown, the other mode and the mode setting stay
    const mode = editedMode();
    update({ ...settings, [mode]: defaultModeColors(mode) });
});

document.getElementById("theme-reset-all")!.addEventListener("click", () => {
    clearSettings();
    settings = loadSettings();
    syncModes();
    render();
});

// The theme may change in another tab, the mode with the device
window.addEventListener("storage", () => {
    settings = loadSettings();
    render();
});
onSystemModeChange(() => render());

// The preview only shows the styles
document.querySelectorAll(".theme-preview a").forEach((link) =>
    link.addEventListener("click", (event) => event.preventDefault()),
);
