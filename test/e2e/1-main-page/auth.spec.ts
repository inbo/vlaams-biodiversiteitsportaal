import { type Page } from "@playwright/test";
import { test, expect } from "../../support/fixtures";
import { clickLogin, loginPageActions } from "../../support/auth";
import { env } from "../../support/env";

// These tests log in and out themselves, without the shared storage state.
// They run in the "login-logout" project, after all other tests (and without
// traces, which would record the password), see playwright.config.ts.
test.describe("Can login from the homepage", () => {
  test("Can login/logout with email and password and adjust banner login status", async ({ page }) => {
    await page.goto("/");

    await assertIsNotLoggedIn(page);
    await login(page);
    await assertIsLoggedIn(page);
    await logout(page);
    await assertIsNotLoggedIn(page);
  });

  // "lists" is the species-lists v2 React app, its header comes from
  // @inbo/vbp-branding and has the same auth menu test ids as the portal banner
  for (const service of ["bie-hub", "biocache-hub", "collectory", "lists"]) {
    test(`[${service}] Login/logout on mainpage means logged in in ${service}`, async ({ page }) => {
      // Only the portal banner has the coloured login icon
      const checkLoginIcon = service !== "lists";

      await page.goto("/");

      await assertIsNotLoggedIn(page);
      await login(page);
      await assertIsLoggedIn(page);

      await page.goto(`/${service}/`);
      await assertIsLoggedIn(page, checkLoginIcon);

      await page.goto("/");
      await assertIsLoggedIn(page);
      await logout(page);
      await assertIsNotLoggedIn(page);

      await page.goto(`/${service}/`);
      await assertIsNotLoggedIn(page, checkLoginIcon);
    });
  }
});

/*
 * The auth menu has the same data-testids in the portal banner and in the
 * @inbo/vbp-branding React header:
 * - "auth-menu": the menu button, with data-auth-state "loading", "signed-in"
 *   or "signed-out"
 * - "auth-login", "auth-logout", "auth-my-profile", "auth-my-lists", ...: the items
 * The portal menu opens on click and hides the items of the other state with
 * CSS, the React one opens on hover and only renders the current items, so
 * only check visibility.
 */
const authMenu = (page: Page) => page.getByTestId("auth-menu");
const authMenuItems = (page: Page) =>
  page.locator('[data-testid="auth-login"]:visible, [data-testid="auth-logout"]:visible');

// Retry the toggle: right after navigation the click can land before the
// dropdown handlers are attached
async function setAuthMenu(page: Page, open: boolean) {
  await expect(async () => {
    const isOpen = async () => (await authMenuItems(page).count()) > 0;
    if ((await isOpen()) !== open) {
      // Hover opens and leaving closes the React menu, a click toggles the portal one
      if (open) {
        await authMenu(page).hover();
      } else {
        await page.mouse.move(0, 0);
      }
      await page.waitForTimeout(500);
      if ((await isOpen()) !== open) {
        await authMenu(page).click();
      }
    }
    await expect(authMenuItems(page)).toHaveCount(open ? 1 : 0, { timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}

const openAuthMenu = (page: Page) => setAuthMenu(page, true);
const closeAuthMenu = (page: Page) => setAuthMenu(page, false);

async function login(page: Page) {
  await clickLogin(page);
  await loginPageActions(page);
  await page.waitForURL((url) => url.href.startsWith(env.BASE_URL));
  await expect(authMenu(page)).toHaveAttribute("data-auth-state", "signed-in");
}

async function logout(page: Page) {
  await openAuthMenu(page);
  await page.getByTestId("auth-logout").click();
  await expect(authMenu(page)).toHaveAttribute("data-auth-state", "signed-out");
}

async function assertIsLoggedIn(page: Page, checkLoginIcon = true) {
  // Waits until the page has loaded the session
  await expect(authMenu(page)).toHaveAttribute("data-auth-state", "signed-in");
  await openAuthMenu(page);
  await expect(page.getByTestId("auth-login")).toBeHidden();
  await expect(page.getByTestId("auth-logout")).toBeVisible();
  await expect(page.getByTestId("auth-my-profile")).toBeVisible();
  await expect(page.getByTestId("auth-my-lists")).toBeVisible();
  if (checkLoginIcon) {
    // The login icon has the INBO primary color
    await expect(page.locator("#login-icon")).toBeVisible();
    await expect(page.locator("#login-icon")).toHaveCSS("color", "rgb(192, 67, 132)");
  }
  await closeAuthMenu(page);
}

async function assertIsNotLoggedIn(page: Page, checkLoginIcon = true) {
  await expect(authMenu(page)).toHaveAttribute("data-auth-state", "signed-out");
  await openAuthMenu(page);
  await expect(page.getByTestId("auth-login")).toBeVisible();
  await expect(page.getByTestId("auth-logout")).toBeHidden();
  await expect(page.getByTestId("auth-my-profile")).toBeHidden();
  if (checkLoginIcon) {
    await expect(page.locator("#login-icon")).toBeVisible();
    await expect(page.locator("#login-icon")).toHaveCSS("color", "rgb(136, 136, 136)");
  }
  await closeAuthMenu(page);
}
