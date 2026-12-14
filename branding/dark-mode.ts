import postcss, { type Container, type Declaration, type Rule } from "postcss";
import * as sass from "sass-embedded";
import { compileThemed, type ThemedCompileOptions } from "./theme-bridge";

/**
 * Adds a dark mode to a stylesheet that has none (Bootstrap 3).
 *
 * The stylesheet is compiled twice by theme-bridge.ts: as is, and with the
 * dark mode variables of `darkPrelude` set first. For every rule with
 * declarations that differ, a copy with only those declarations and their
 * dark values is put right after it, for the html element having
 * `darkSelector`. Both compiles must have the same structure, as the theme
 * compiles in theme-bridge.ts, else the build fails.
 *
 * The dark selector is wrapped in :where(), so the copies have the
 * specificity and the position of the rules they override: the cascade in
 * dark mode is the one of a stylesheet compiled with the dark variables.
 * (Appended at the end with extra specificity, `a.list-group-item` in dark
 * mode would beat `.list-group-item.active`, which keeps its theme colour.)
 */
export interface DarkModeCompileOptions extends ThemedCompileOptions {
    /** Scss setting the dark mode variables, relative to the entry */
    darkPrelude: string;
    /** Attribute selector set on the html element in dark mode */
    darkSelector: string;
}

export interface DarkModeCompileResult {
    css: string;
    themed: number;
    fixed: string[];
    /** Declarations added for the dark mode */
    dark: number;
}

export async function compileWithDarkMode(
    options: DarkModeCompileOptions,
): Promise<DarkModeCompileResult> {
    const { darkPrelude, darkSelector, style, ...themed } = options;
    const [light, dark] = await Promise.all([
        compileThemed({ ...themed, style: "expanded" }),
        compileThemed({
            ...themed,
            prelude: `${themed.prelude ?? ""}\n${darkPrelude}`,
            style: "expanded",
        }),
    ]);

    const root = postcss.parse(light.css);
    const lightDecls = declarations(root);
    const darkDecls = declarations(postcss.parse(dark.css));
    if (
        lightDecls.length !== darkDecls.length ||
        lightDecls.some((decl, i) => decl.prop !== darkDecls[i].prop)
    ) {
        throw new Error(
            `${options.entry}: the structure of the stylesheet changes in dark mode, the dark mode cannot be derived by comparing them`,
        );
    }

    // Changed declarations per rule
    const changes = new Map<Rule, { decl: Declaration; dark: Declaration }[]>();
    const errors: string[] = [];
    lightDecls.forEach((decl, i) => {
        const darkDecl = darkDecls[i];
        if (decl.value === darkDecl.value && decl.important === darkDecl.important) {
            return;
        }
        const rule = decl.parent;
        if (rule?.type !== "rule") {
            errors.push(`${decl.prop} outside of a rule changes in dark mode`);
            return;
        }
        const parent = rule.parent;
        if (parent?.type === "atrule" && /keyframes$/.test((parent as postcss.AtRule).name)) {
            errors.push(`@keyframes ${(parent as postcss.AtRule).params} changes in dark mode`);
            return;
        }
        const list = changes.get(rule as Rule) ?? [];
        list.push({ decl, dark: darkDecl });
        changes.set(rule as Rule, list);
    });
    if (errors.length > 0) {
        throw new Error(`${options.entry}: ${errors.join(", ")}`);
    }

    let count = 0;
    for (const [rule, changed] of changes) {
        const copy = rule.clone({ nodes: [] });
        copy.selectors = rule.selectors.map((selector) =>
            darkSelectorFor(selector, darkSelector),
        );
        for (const { decl, dark: darkDecl } of changed) {
            copy.append(
                decl.clone({ value: darkDecl.value, important: darkDecl.important }),
            );
            count++;
        }
        rule.after(copy);
    }

    let css = root.toString();
    if (style === "compressed") {
        css = (await sass.compileStringAsync(css, { style: "compressed" })).css;
    }
    return { css, themed: light.themed, fixed: light.fixed, dark: count };
}

/**
 * `.btn` → `:where([mode]) .btn`, `html` → `html:where([mode])`: the dark
 * mode condition without specificity of its own
 */
export function darkSelectorFor(selector: string, darkSelector: string): string {
    const condition = `:where(${darkSelector})`;
    const trimmed = selector.trim();
    for (const element of ["html", ":root"]) {
        if (new RegExp(`^${element}(?![\\w-])`).test(trimmed)) {
            return `${element}${condition}${trimmed.slice(element.length)}`;
        }
    }
    return `${condition} ${trimmed}`;
}

function declarations(root: Container): Declaration[] {
    const result: Declaration[] = [];
    root.walkDecls((decl) => {
        result.push(decl);
    });
    return result;
}
