import { expect, test } from "@playwright/test";
import {
  cleanupDevice,
  createRaceViaApi,
  deleteRaceViaApi,
  openHelp,
  pastIso,
  seedDeviceAsUser,
} from "./helpers";

test.describe("home and help", () => {
  let raceId: string;
  let deviceId: string;

  test.beforeAll(async () => {
    const created = await createRaceViaApi({
      name: `[e2e] ホーム ${Date.now()}`,
      category: "female",
      startsAt: pastIso(48),
      endsAt: pastIso(24),
      teams: ["赤", "青"],
    });
    raceId = created.raceId;
  });

  test.afterAll(async () => {
    if (raceId) await deleteRaceViaApi(raceId);
  });

  test.afterEach(async () => {
    if (deviceId) await cleanupDevice(deviceId);
  });

  test("lists races with category badges and period status", async ({
    page,
  }) => {
    deviceId = await seedDeviceAsUser(page, "e2eホームユーザー");
    await page.goto("/");
    await expect(page.getByText("大会を選んで参加")).toBeVisible();
    await expect(page.getByText(`[e2e] ホーム`, { exact: false })).toBeVisible();
    await expect(page.getByText("女子").first()).toBeVisible();
    await expect(page.getByText("期間外・練習可").first()).toBeVisible();
  });

  test("opens help guide with practice and admin steps", async ({ page }) => {
    deviceId = await seedDeviceAsUser(page, "e2eヘルプユーザー");
    await page.goto(`/races/${raceId}`);
    await expect(page.getByRole("button", { name: "使い方を見る" })).toBeVisible({
      timeout: 30_000,
    });
    await openHelp(page);
    await expect(page.getByText("1. 大会を選ぶ")).toBeVisible();
    await expect(page.getByText("5. 参加期間と練習計測")).toBeVisible();
    await expect(page.getByText("練習計測モード")).toBeVisible();
    await expect(page.getByText("12. 大会を編集する（管理者）")).toBeVisible();
    await page.getByRole("button", { name: "閉じる" }).last().click();
    await expect(page.getByRole("dialog", { name: "使い方" })).toHaveCount(0);
  });
});
