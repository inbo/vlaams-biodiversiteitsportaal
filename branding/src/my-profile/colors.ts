import { clearTheme, loadTheme, saveTheme } from "../theme/theme";
import {
    BACKGROUND_COLORS,
    contrastRatio,
    DEFAULT_COLORS,
    MIN_CONTRAST,
    MIN_CONTRAST_LARGE,
    normalizeHex,
    parseHex,
    PRESETS,
    sameColors,
    textColorOn,
    THEME_COLORS,
    WHITE,
    type ThemeColorName,
    type ThemeColors,
} from "../theme/tokens";

// Dutch labels, replaced by i18next (data-i18n) once the locale is loaded
const COLOR_LABELS: Record<ThemeColorName, string> = {
    primary: "Hoofdkleur",
    secondary: "Tweede kleur",
    link: "Links",
    "link-hover": "Links onder de muis",
};
const PRESET_LABELS: Record<string, string> = {
    inbo: "INBO (standaard)",
    forest: "Bos",
    sea: "Zee",
    heath: "Heide",
    colorblind: "Kleurenblindvriendelijk",
    "high-contrast": "Hoog contrast",
};

const stored = loadTheme();
const state: { colors: ThemeColors; preset: string | null } = stored
    ? { colors: stored.colors, preset: stored.preset }
    : { colors: { ...DEFAULT_COLORS }, preset: PRESETS[0].id };

const presetButtons = new Map<string, HTMLButtonElement>();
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
        for (const name of THEME_COLORS) {
            const swatch = element("span", { class: "theme-swatch" });
            swatch.style.backgroundColor = preset.colors[name];
            swatches.append(swatch);
        }
        button.append(
            swatches,
            element(
                "span",
                {
                    class: "theme-preset-name",
                    "data-i18n": `theme.preset.${preset.id}`,
                },
                PRESET_LABELS[preset.id] ?? preset.id,
            ),
        );
        button.addEventListener("click", () => {
            update({ ...preset.colors }, preset.id);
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
            text.value = state.colors[name];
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
    const colors = { ...state.colors, [name]: value };
    update(colors, PRESETS.find((p) => sameColors(p.colors, colors))?.id ?? null, updateText);
}

let savedTimeout: number | undefined;

function update(colors: ThemeColors, preset: string | null, updateText = true) {
    state.colors = colors;
    state.preset = preset;
    saveTheme(colors, preset);
    render(updateText);

    const saved = document.getElementById("theme-saved")!;
    saved.classList.remove("hidden");
    window.clearTimeout(savedTimeout);
    savedTimeout = window.setTimeout(() => saved.classList.add("hidden"), 2000);
}

function render(updateText = true) {
    for (const [id, button] of presetButtons) {
        const active = id === state.preset;
        button.classList.toggle("active", active);
        button.setAttribute("aria-checked", String(active));
    }

    for (const [name, { picker, text, row }] of colorInputs) {
        const value = state.colors[name];
        picker.value = value;
        if (updateText) {
            text.value = value;
        }

        const rgb = parseHex(value)!;
        const usages = BACKGROUND_COLORS.includes(name)
            ? [
                  // Text on the colour (buttons, labels)
                  { usage: "background", foreground: textColorOn(rgb), background: rgb, minimum: MIN_CONTRAST },
                  // The colour on the page (titles, banner, borders)
                  { usage: "text", foreground: rgb, background: WHITE, minimum: MIN_CONTRAST_LARGE },
              ]
            : [{ usage: "text", foreground: rgb, background: WHITE, minimum: MIN_CONTRAST }];

        let readable = true;
        for (const { usage, foreground, background, minimum } of usages) {
            const ratio = contrastRatio(foreground, background);
            readable &&= ratio >= minimum;
            const sample = row.querySelector<HTMLElement>(
                `.theme-contrast-sample[data-usage="${usage}"]`,
            )!;
            sample.style.color = `rgb(${foreground.r}, ${foreground.g}, ${foreground.b})`;
            sample.style.backgroundColor = `rgb(${background.r}, ${background.g}, ${background.b})`;
            row.querySelector(
                `.theme-contrast-ratio[data-usage="${usage}"]`,
            )!.textContent = `${ratio.toFixed(1)}:1`;
        }
        row
            .querySelector(".theme-contrast-warning")!
            .classList.toggle("hidden", readable);
    }
}

renderPresets(document.getElementById("theme-presets")!);
renderColors(document.getElementById("theme-colors")!);
render();

document.getElementById("theme-reset")!.addEventListener("click", () => {
    clearTheme();
    state.colors = { ...DEFAULT_COLORS };
    state.preset = PRESETS[0].id;
    render();
});

// The theme may change in another tab
window.addEventListener("storage", () => {
    const theme = loadTheme();
    state.colors = theme ? theme.colors : { ...DEFAULT_COLORS };
    state.preset = theme ? theme.preset : PRESETS[0].id;
    render();
});

// The preview only shows the styles
document.querySelectorAll(".theme-preview a").forEach((link) =>
    link.addEventListener("click", (event) => event.preventDefault()),
);
