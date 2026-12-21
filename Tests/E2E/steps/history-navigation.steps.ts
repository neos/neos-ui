import {expect} from "@playwright/test";
import {createBdd} from "playwright-bdd";

const {When, Then} = createBdd();

// ── When ──────────────────────────────────────────────────────────────────────

When("I go back in the browser history", async ({page}) => {
    await page.goBack();

    // The ui reloads itself when the browser history is used, so we have to wait for the
    // reloaded page to be ready.
    await page.waitForLoadState("networkidle");
});

When("I go forward in the browser history", async ({page}) => {
    await page.goForward();
    await page.waitForLoadState("networkidle");
});

// ── Then ──────────────────────────────────────────────────────────────────────

Then("the {string} page should be displayed", async ({page}, pageTitle: string) => {
    // The currently displayed document is marked as active in the page tree.
    await expect(
        page.locator('[role="treeitem"] [role="button"][class*="isActive"]').filter({hasText: pageTitle}),
    ).toBeVisible();
});
