import { devices, expect, test } from "@playwright/test";

const notice = "行動版介面調整中，請暫時使用電腦版。";
const continueLabel = "繼續使用電腦版";

test.beforeEach(async ({ page }) => {
  await page.route("**/src/lib/supabase.js*", route => route.fulfill({
    contentType: "text/javascript",
    body: `
      export const hasSupabaseConfig = true;
      export const supabase = {
        auth: {
          getSession: async () => ({ data: { session: null } }),
          onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
        },
        rpc: async () => ({ data: { trip: { title: "手機唯讀驗收" } }, error: null }),
      };
    `,
  }));
});

test.describe("phone access", () => {
  const { viewport, deviceScaleFactor, userAgent, isMobile, hasTouch } = devices["iPhone 13"];
  test.use({ viewport, deviceScaleFactor, userAgent, isMobile, hasTouch });

  test("shows the initial notice and remembers Continue across reloads and workspaces", async ({ page }) => {
    const login = page.getByRole("button", { name: "使用 Google 登入", exact: true });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: notice, exact: true })).toBeVisible();
    await expect(login).toHaveCount(0);
    await page.getByRole("button", { name: continueLabel, exact: true }).click();
    await expect(login).toBeVisible();

    await page.reload();
    await expect(login).toBeVisible();
    await expect(page.getByRole("heading", { name: notice, exact: true })).toHaveCount(0);
    await page.goto("/demo/timeline");
    await expect(page.getByRole("navigation", { name: "日期切換" })).toBeVisible();
  });

  test("opens the public read-only share before any mobile choice", async ({ page }) => {
    await page.goto("/?share=mobile-entry-fixture");
    await expect(page.getByRole("heading", { name: "手機唯讀驗收", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: continueLabel, exact: true })).toHaveCount(0);
  });
});

test("a desktop browser reaches the workspace entry at both desktop and narrow widths", async ({ page }) => {
  const login = page.getByRole("button", { name: "使用 Google 登入", exact: true });
  await page.goto("/");
  await expect(login).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(login).toBeVisible();
  await expect(page.getByRole("button", { name: continueLabel, exact: true })).toHaveCount(0);
});
