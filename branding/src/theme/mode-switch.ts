import { loadSettings, onSystemModeChange, saveSettings } from "@inbo/vbp-branding/theme";
import { MODE_SETTINGS, type ModeSetting } from "@inbo/vbp-branding/theme";

/**
 * Light / dark / device buttons, on /my-profile.html, /my-profile/colors.html
 * and the theme previews. Framework neutral, styled by the page.
 */

// Dutch labels, replaced by i18next (data-i18n) once the locale is loaded
const MODES: Record<ModeSetting, { label: string; icon: string }> = {
    light: { label: "Licht", icon: "fa-sun" },
    dark: { label: "Donker (bèta)", icon: "fa-moon" },
    system: { label: "Zoals je toestel", icon: "fa-circle-half-stroke" },
};

/**
 * Fills `container` (a radiogroup) with a button per mode setting. Returns a
 * function that shows the stored setting again; it is called when the setting
 * changes here or in another tab, and after `onChange`.
 */
export function renderModeSwitch(
    container: HTMLElement,
    { buttonClass, onChange }: { buttonClass: string; onChange?: () => void },
): () => void {
    container.setAttribute("role", "radiogroup");
    const buttons = MODE_SETTINGS.map((mode) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = buttonClass;
        button.setAttribute("role", "radio");
        button.dataset.mode = mode;

        const icon = document.createElement("i");
        icon.className = `fa-solid ${MODES[mode].icon}`;
        icon.setAttribute("aria-hidden", "true");
        const label = document.createElement("span");
        label.dataset.i18n = `theme.mode.${mode}`;
        label.textContent = MODES[mode].label;
        button.append(icon, label);

        button.addEventListener("click", () => {
            saveSettings({ ...loadSettings(), mode });
            sync();
            onChange?.();
        });
        container.append(button);
        return button;
    });

    const sync = () => {
        const { mode } = loadSettings();
        for (const button of buttons) {
            const active = button.dataset.mode === mode;
            button.classList.toggle("active", active);
            button.setAttribute("aria-checked", String(active));
        }
    };
    sync();
    window.addEventListener("storage", sync);
    onSystemModeChange(sync);
    return sync;
}
