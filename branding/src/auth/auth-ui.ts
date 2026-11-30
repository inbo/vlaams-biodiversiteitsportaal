import { getUser, isLoggedIn, login, logout, userManagerPromise } from "./auth";
import settings from "../settings";
import { loginArgsForClick } from "@inbo/vbp-branding/auth";

const uiReady = new Promise<void>((resolve) =>
    document.addEventListener("DOMContentLoaded", () => resolve()),
);
export async function initAuthUi() {
    addAuthButtonClickHandlers();
    setAuthMenuStatus();

    const mgr = await userManagerPromise;
    mgr.events.addUserLoaded(async () => {
        setAuthMenuStatus();
    });
    mgr.events.addUserUnloaded(async () => {
        setAuthMenuStatus();
    });
}

initAuthUi();

async function setAuthMenuStatus() {
    await uiReady;

    // Shared with the React header of @inbo/vbp-branding, for the e2e tests:
    // "loading" (set in the html) until the auth state is known
    const signedIn = (await getUser()) !== null && (await isLoggedIn());
    document
        .querySelectorAll<HTMLElement>('[data-testid="auth-menu"]')
        .forEach((element) => {
            element.dataset.authState = signedIn ? "signed-in" : "signed-out";
        });

    Array.from(
        document.getElementsByClassName("login-status-dependent"),
    ).forEach(async (element) => {
        const user = await getUser();
        if (user !== null && (await isLoggedIn())) {
            element.classList.remove(settings.auth.ala.logoutClass);
            element.classList.add(settings.auth.ala.loginClass);

            (
                document.getElementById(
                    "my-annotated-records",
                )! as HTMLAnchorElement
            ).href =
                `/biocache-hub/occurrences/search/?q=*:*&fq=assertion_user_id:%22${user.profile.sub}%22`;
        } else {
            element.classList.remove(settings.auth.ala.loginClass);
            element.classList.add(settings.auth.ala.logoutClass);
        }
    });
}

async function addAuthButtonClickHandlers() {
    await uiReady;

    const loginButtons = document.getElementsByClassName("login-button");
    for (const button of loginButtons) {
        // Use JS based login when no href supplied
        const target = button as HTMLAnchorElement;
        if (target.href.includes("replace-with-authui-onclick")) {
            button.addEventListener("click", async (e) => {
                e.preventDefault();
                await login(loginArgsForClick(e as MouseEvent));
            });
        } else {
            // Grails service login link (/<service>/login?path=...): the
            // service's pac4j client cannot pass kc_idp_hint, so holding CTRL
            // first logs in through the frontend client with Keycloak's
            // username/password form and then returns to the service login,
            // which completes silently on the Keycloak SSO session.
            button.addEventListener("click", async (e) => {
                if (!(e as MouseEvent).ctrlKey) {
                    return;
                }
                e.preventDefault();
                // Read at click time, the biocache-hub fix below rewrites it
                await login(
                    loginArgsForClick(e as MouseEvent, {
                        redirect_uri: target.href,
                    }),
                );
            });
        }

        // Fix biocache-hub redirect
        if (target.href.startsWith(`${settings.domain}/biocache-hub`)) {
            const targetUrl = new URL(target.href);
            targetUrl.searchParams.set("path", window.location.href);
            target.href = targetUrl.toString();
        }
    }
    const logoutButtons = document.getElementsByClassName("logout-button");

    for (const button of logoutButtons) {
        const target = button as HTMLAnchorElement;
        if (target.href.includes("replace-with-authui-onclick")) {
            button.addEventListener("click", async (e) => {
                e.preventDefault();
                await logout();
            });
        }
    }
}
