import { expect, test } from "@playwright/test";
import {
  cleanupDevice,
  createRaceViaApi,
  deleteRaceViaApi,
  futureIso,
  seedDeviceAsUser,
} from "./helpers";

test.describe("join, practice measure, display", () => {
  let raceId: string;
  let deviceId: string;

  test.beforeAll(async () => {
    const created = await createRaceViaApi({
      name: `[e2e] 練習計測 ${Date.now()}`,
      category: "male",
      startsAt: futureIso(24),
      endsAt: futureIso(48),
      teams: ["一中", "二中", "三中"],
    });
    raceId = created.raceId;
  });

  test.afterAll(async () => {
    if (raceId) await deleteRaceViaApi(raceId);
  });

  test.afterEach(async () => {
    if (deviceId) await cleanupDevice(deviceId);
  });

  test("joins, practice-measures, shows local result, clears on reload", async ({
    page,
  }) => {
    deviceId = await seedDeviceAsUser(page, `e2e計測_${Date.now()}`);
    await page.goto(`/races/${raceId}`);

    // Auto-join via device profile name should skip join form.
    // Out-of-period races open on the display tab.
    await expect(page.getByRole("tab", { name: "計測（練習）" })).toBeVisible({
      timeout: 30_000,
    });
    await page.getByRole("tab", { name: "計測（練習）" }).click();
    await expect(page.getByText("練習計測モード")).toBeVisible();

    await page.getByRole("button", { name: "A地点" }).click();
    await page.getByRole("button", { name: "一中" }).click();
    await page.getByRole("button", { name: "二中" }).click();
    await page.getByRole("button", { name: "計測終了" }).click();

    await expect(page.getByText("練習・再読み込みで消えます")).toBeVisible();
    await expect(page.getByText("一中")).toBeVisible();
    await expect(page.getByText("二中")).toBeVisible();

    await page.reload();
    await expect(page.getByRole("tab", { name: "計測（練習）" })).toBeVisible({
      timeout: 30_000,
    });
    await page.getByRole("tab", { name: "表示" }).click();
    await expect(page.getByText("練習・再読み込みで消えます")).toHaveCount(0);
  });

  test("requires location before tapping teams", async ({ page }) => {
    deviceId = await seedDeviceAsUser(page, `e2e地点_${Date.now()}`);
    await page.goto(`/races/${raceId}`);
    await expect(page.getByRole("tab", { name: "計測（練習）" })).toBeVisible({
      timeout: 30_000,
    });
    await page.getByRole("tab", { name: "計測（練習）" }).click();

    await page.getByRole("button", { name: "一中" }).click();
    await expect(
      page.getByText("先に地点を選んでから、チームをタップしてください")
    ).toBeVisible();
  });
});
