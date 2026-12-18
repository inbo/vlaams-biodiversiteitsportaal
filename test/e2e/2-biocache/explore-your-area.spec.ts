import type { Page, Request } from "@playwright/test";
import { expect, test } from "../../support/fixtures";

// Explore Your Area used to download the complete species list of an area (pageSize=-1, >1 MB
// for 5 km around a city) and the species groups and species lists tabs shared one request, so
// loading one tab aborted the other. Every aborted download logged thousands of
// "ClientAbortException: Broken pipe" errors in biocache-service.
// Added by vbp-bugfix skill

// Ghent, zoom 12 = 5 km radius, all species
const EXPLORE_URL = "/biocache-hub/explore/your-area/#51.0409|3.7232|12|ALL_SPECIES";

const isSpeciesRequest = (url: string) => /\/explore\/(group|specieslist)\/[^/?]+\?/.test(url);

/**
 * Wait until the page made no new explore requests for a while and none are pending.
 * (waitForLoadState("networkidle") only waits once, it returns immediately after a later action.)
 */
async function waitForExploreRequests(page: Page) {
  const pending = new Set<Request>();
  let lastActivity = Date.now();
  const isExplore = (request: Request) => request.url().includes("/explore/");
  const started = (request: Request) => {
    if (isExplore(request)) {
      pending.add(request);
      lastActivity = Date.now();
    }
  };
  const finished = (request: Request) => {
    if (pending.delete(request)) lastActivity = Date.now();
  };
  page.on("request", started);
  page.on("requestfinished", finished);
  page.on("requestfailed", finished);
  try {
    await expect
      .poll(() => pending.size === 0 && Date.now() - lastActivity > 1500, { timeout: 30_000, intervals: [250] })
      .toBe(true);
  } finally {
    page.off("request", started);
    page.off("requestfinished", finished);
    page.off("requestfailed", finished);
  }
}

test.describe("Explore your area", () => {
  test("[vbp-bugfix] species tables are paginated and do not abort each other", async ({ page }) => {
    const speciesRequests: Request[] = [];
    const failedRequests: string[] = [];
    page.on("request", (request) => {
      if (isSpeciesRequest(request.url())) speciesRequests.push(request);
    });
    page.on("requestfailed", (request) => {
      if (isSpeciesRequest(request.url())) failedRequests.push(request.url());
    });

    await page.goto(EXPLORE_URL);

    const rows = page.locator("#rightList tbody tr:not(.loadMoreSpecies)");
    await page.locator("a[href='#speciesGroupsTab']").click();
    await expect(rows).toHaveCount(50, { timeout: 30_000 });
    await expect(page.locator("#rightList .loadMoreSpecies a")).toBeVisible();
    // give the species lists tab time to load as well
    await waitForExploreRequests(page);

    const urls = speciesRequests.map((r) => r.url());
    for (const url of urls) {
      expect(new URL(url).searchParams.get("pageSize"), url).toBe("50");
    }
    const groupUrls = urls.filter((u) => u.includes("/explore/group/"));
    expect(groupUrls, "species group requested more than once").toEqual([...new Set(groupUrls)]);
    expect(failedRequests, "aborted species requests").toEqual([]);

    // "Show more species" fetches the next page only
    const nextPage = page.waitForRequest((r) => isSpeciesRequest(r.url()) && r.url().includes("start=50"));
    await page.locator("#rightList .loadMoreSpecies a").click();
    await nextPage;
    await expect(rows).toHaveCount(100);
    await expect(rows.nth(50).locator("td.speciesIndex")).toHaveText("51.");

    // sorting by scientific name is done by the service and starts again at the first page
    const sorted = page.waitForRequest(
      (r) =>
        isSpeciesRequest(r.url()) &&
        new URL(r.url()).searchParams.get("sort") === "index" &&
        new URL(r.url()).searchParams.get("start") === "0",
    );
    await page.locator("#rightList thead a[data-sort='taxa']").click();
    await sorted;
    await expect(rows).toHaveCount(50);
    const names = await rows.locator("a.taxonBrowse2").allTextContents();
    // the service sorts on the facet value "<scientific name>|<guid>|...", so a subspecies comes
    // before its species ("Acanthis flammea flammea|" < "Acanthis flammea|")
    const facetValue = (name: string) => `${name}|`;
    expect(names).toEqual(
      [...names].sort((a, b) => (facetValue(a) < facetValue(b) ? -1 : facetValue(a) > facetValue(b) ? 1 : 0)),
    );

    // species lists tab: own table, own paging, and switching tabs keeps the species groups table
    // (on dev the lists can have no records in this area, then there is nothing to page through)
    const listsResponse = page.waitForResponse((r) => r.url().includes("/explore/specieslists?"));
    await page.locator("a[href='#speciesListsTab']").click();
    const lists: { speciesCount: number }[] = await (await listsResponse).json();
    const speciesLists = page.locator("#taxa-level-0-sl tbody tr");
    await expect(speciesLists).toHaveCount(lists.length);
    await waitForExploreRequests(page);
    // the first list is selected when the tab opens, clicking another one always loads it
    const listIndex = lists.findIndex((list, idx) => idx > 0 && list.speciesCount > 0);
    if (listIndex > 0) {
      const listRequest = page.waitForRequest((r) => r.url().includes("/explore/specieslist/"));
      await speciesLists.nth(listIndex).click();
      expect(new URL((await listRequest).url()).searchParams.get("pageSize")).toBe("50");
      const listRows = page.locator("#rightListSL tbody tr:not(.loadMoreSpecies)");
      await expect(listRows.first()).toBeVisible();
      expect(await listRows.count()).toBeLessThanOrEqual(50);
    }
    await expect(rows).toHaveCount(50);
    expect(failedRequests, "aborted species requests").toEqual([]);
  });

  test("[vbp-bugfix] moving the marker loads the species once, without aborting it", async ({ page }) => {
    // one species list, so the species lists tab reloads on a move too (dev has no authoritative lists)
    await page.route("**/explore/specieslists?**", (route) =>
      route.fulfill({ json: [{ drUid: "dr565", name: "Test list", count: 100, speciesCount: 10 }] }),
    );
    // the species of a 5 km area take 0.5-1.5 s on prod, slow dev down so the requests overlap
    await page.route("**/explore/group/**", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      await route.continue().catch(() => {});
    });
    const groupRequests: string[] = [];
    const overviewRequests: string[] = [];
    const failedRequests: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/explore/group/")) groupRequests.push(request.url());
      if (/\/explore\/(groups|specieslists)\?/.test(request.url())) overviewRequests.push(request.url());
    });
    page.on("requestfailed", (request) => {
      if (isSpeciesRequest(request.url())) failedRequests.push(request.url());
    });

    await page.goto(EXPLORE_URL);
    await waitForExploreRequests(page);

    const movedResponse = page.waitForResponse((response) => response.url().includes("/explore/group/ALL_SPECIES?") && response.url().includes("lat=51.0500"));
    // what the marker 'dragend' handler does
    await page.evaluate(() => {
      const w = window as any;
      w.updateMarkerPosition(w.L.latLng(51.05, 3.73));
      w.loadGroups();
    });
    await movedResponse;
    // give a repeated request (hash change -> initialize) the time to show up
    await waitForExploreRequests(page);

    const moved = groupRequests.filter((url) => url.includes("lat=51.0500"));
    expect(
      overviewRequests.filter((url) => url.includes("/explore/groups?") && url.includes("lat=51.0500")),
      "species groups of the new location requested more than once",
    ).toHaveLength(1);
    expect(moved, "species of the new location requested more than once").toHaveLength(1);
    expect(failedRequests, "aborted species requests").toEqual([]);
    await expect(page.locator("#rightList tbody tr:not(.loadMoreSpecies)")).toHaveCount(50);
  });

  test("[vbp-bugfix] species lists tab is only loaded when it is opened", async ({ page }) => {
    // dev has no authoritative species lists
    await page.route("**/explore/specieslists?**", (route) =>
      route.fulfill({
        json: [
          { drUid: "dr565", name: "Test list", count: 100, speciesCount: 10 },
          { drUid: "dr566", name: "Other list", count: 50, speciesCount: 5 },
        ],
      }),
    );
    const requests: string[] = [];
    page.on("request", (request) => {
      if (/\/explore\/(groups|group|specieslists|specieslist)[/?]/.test(request.url())) requests.push(request.url());
    });
    const count = (pattern: RegExp) => requests.filter((url) => pattern.test(url)).length;
    const LISTS = /\/explore\/specieslists\?/;
    const LIST = /\/explore\/specieslist\//;
    const GROUPS = /\/explore\/groups\?/;

    await page.goto(EXPLORE_URL);
    await expect(page.locator("#rightList tbody tr").first()).toBeVisible({ timeout: 30_000 });
    await waitForExploreRequests(page);
    expect(count(GROUPS), "species groups loaded once").toBe(1);
    expect(count(LISTS) + count(LIST), "species lists loaded before the tab was opened").toBe(0);

    // opening the tab loads the lists and selects the first one
    await page.locator("a[href='#speciesListsTab']").click();
    await expect(page.locator("#taxa-level-0-sl tbody tr")).toHaveCount(2);
    await expect(page.locator("#taxa-level-0-sl tbody tr").first()).toHaveClass(/activeRow/);
    await waitForExploreRequests(page);
    expect(count(LISTS)).toBe(1);
    expect(requests.filter((url) => LIST.test(url) && url.includes("/dr565?"))).toHaveLength(1);

    // switching tabs back and forth does not reload anything
    await page.locator("a[href='#speciesGroupsTab']").click();
    await page.locator("a[href='#speciesListsTab']").click();
    await waitForExploreRequests(page);
    expect(count(GROUPS)).toBe(1);
    expect(count(LISTS)).toBe(1);

    // moving the marker while the lists are shown only reloads the lists (and keeps the selected list)
    await page.locator("#taxa-level-0-sl tbody tr").nth(1).click();
    const movedLists = page.waitForResponse((response) => LISTS.test(response.url()) && response.url().includes("lat=51.0500"));
    await page.evaluate(() => {
      const w = window as any;
      w.updateMarkerPosition(w.L.latLng(51.05, 3.73));
      w.loadVisibleTab();
    });
    await movedLists;
    await waitForExploreRequests(page);
    expect(count(GROUPS), "species groups loaded while hidden").toBe(1);
    expect(requests.filter((url) => LIST.test(url) && url.includes("/dr566?") && url.includes("lat=51.0500"))).toHaveLength(1);
    await expect(page.locator("#taxa-level-0-sl tbody tr").nth(1)).toHaveClass(/activeRow/);

    // the groups tab is loaded for the new location when it is opened
    const movedGroups = page.waitForResponse((response) => GROUPS.test(response.url()) && response.url().includes("lat=51.0500"));
    await page.locator("a[href='#speciesGroupsTab']").click();
    await movedGroups;
    await waitForExploreRequests(page);
    expect(count(GROUPS)).toBe(2);
    expect(requests.filter((url) => url.includes("/explore/group/ALL_SPECIES?") && url.includes("lat=51.0500"))).toHaveLength(1);
  });
});
