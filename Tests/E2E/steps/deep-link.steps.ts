import {expect} from "@playwright/test";
import {createBdd} from "playwright-bdd";
import {contentFrame} from "../helpers/content-iframe";

const {When, Then} = createBdd();

// ── When ──────────────────────────────────────────────────────────────────────

When("I open the deep link for the first content element of the current document", async ({page}) => {
    const contextPath = await contentFrame(page)
        .locator("[data-__neos-node-contextpath]")
        .first()
        .getAttribute("data-__neos-node-contextpath");

    await openDeepLink(page, contextPath);
});

When("I open the deep link for an unknown node", async ({page}) => {
    const contextPath = await contentFrame(page)
        .locator("[data-__neos-node-contextpath]")
        .first()
        .getAttribute("data-__neos-node-contextpath");

    const nodeAddress = JSON.parse(contextPath ?? "{}");
    nodeAddress.aggregateId = "00000000-0000-0000-0000-000000000000";

    await openDeepLink(page, JSON.stringify(nodeAddress));
});

async function openDeepLink(page: import("@playwright/test").Page, contextPath: string | null) {
    await page.goto(`/neos/content?node=${encodeURIComponent(contextPath ?? "")}`);
    await page.waitForSelector('iframe[name="neos-content-main"]');
}

// ── Then ──────────────────────────────────────────────────────────────────────

Then("the content element should be focused in the content frame", async ({page}) => {
    // The focused node is marked with the "markActiveNodeAsFocused" class by the guest frame.
    const focusedElement = contentFrame(page).locator('[class*="markActiveNodeAsFocused"]');
    await expect(focusedElement).toHaveCount(1);
});

Then("the address bar should contain the {string} parameter", async ({page}, parameter: string) => {
    await expect(page).toHaveURL(new RegExp(`[?&]${parameter}=`));
});

Then("I should see the flash message {string}", async ({page}, message: string) => {
    await expect(page.locator('[role="alert"]').filter({hasText: message})).toContainText(message);
});
