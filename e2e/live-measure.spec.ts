import { expect, test } from "@playwright/test";
import {
  cleanupDevice,
  createRaceViaApi,
  deleteRaceViaApi,
  pastIso,
  futureIso,
  seedDeviceAsUser,
  createServiceClient,
} from "./helpers";

test.describe("in-period measurement persists", () => {
  let raceId: string;
  let deviceId: string;

  test.beforeAll(async () => {
    const created = await createRaceViaApi({
      name: `[e2e] 本番計測 ${Date.now()}`,
      category: "female",
      startsAt: pastIso(1),
      endsAt: futureIso(6),
      teams: ["桜", "梅", "松"],
    });
    raceId = created.raceId;
  });

  test.afterAll(async () => {
    if (raceId) await deleteRaceViaApi(raceId);
  });

  test.afterEach(async () => {
    if (deviceId) await cleanupDevice(deviceId);
  });

  test("saves measurement to the database and keeps it after reload", async ({
    page,
  }) => {
    const observerName = `e2e本番_${Date.now()}`;
    deviceId = await seedDeviceAsUser(page, observerName);
    await page.goto(`/races/${raceId}`);

    await expect(page.getByRole("tab", { name: "計測" })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByText("練習計測モード")).toHaveCount(0);
    // Let auto-join reopen cleanup finish before the first tap.
    await page.waitForTimeout(800);

    await page.getByRole("button", { name: "ゴール" }).click();
    await page.getByRole("button", { name: "桜" }).click();
    await page.getByRole("button", { name: "梅" }).click();
    await expect(page.getByRole("button", { name: "計測終了" })).toBeVisible();
    await page.getByRole("button", { name: "計測終了" }).click();
    await expect(page.getByRole("tab", { name: "表示" })).toBeVisible();
    await expect(page.getByText("計測一覧")).toBeVisible();
    await expect(page.getByText("ゴール").first()).toBeVisible();
    await expect(page.getByText("練習・再読み込みで消えます")).toHaveCount(0);

    await page.reload();
    await expect(page.getByRole("tab", { name: "表示" })).toBeVisible({
      timeout: 30_000,
    });
    await page.getByRole("tab", { name: "表示" }).click();
    await expect(page.getByText("ゴール").first()).toBeVisible();
    await expect(page.getByText("まだ計測がありません")).toHaveCount(0);

    const supabase = createServiceClient();
    const { data: sessions } = await supabase
      .from("measurement_sessions")
      .select("id, status")
      .eq("race_id", raceId)
      .eq("status", "completed");
    expect((sessions ?? []).length).toBeGreaterThan(0);
  });

  test("undo removes the last tap before complete", async ({ page }) => {
    deviceId = await seedDeviceAsUser(page, `e2e取消_${Date.now()}`);
    await page.goto(`/races/${raceId}`);
    await expect(page.getByRole("tab", { name: "計測" })).toBeVisible({
      timeout: 30_000,
    });
    await page.waitForTimeout(800);

    await page.getByRole("button", { name: "A地点" }).click();
    await page.getByRole("button", { name: "桜" }).click();
    await page.getByRole("button", { name: "梅" }).click();
    await page.getByRole("button", { name: "直前の入力を取り消す" }).click();
    await expect(page.getByRole("button", { name: "梅" })).toBeEnabled();
    await page.getByRole("button", { name: "松" }).click();
    await page.getByRole("button", { name: "計測終了" }).click();
    await expect(page.getByText("計測一覧")).toBeVisible();
    await expect(page.getByText("松", { exact: true }).first()).toBeVisible();
  });

  test("tapping every team auto-completes the measurement", async ({
    page,
  }) => {
    deviceId = await seedDeviceAsUser(page, `e2e全タップ_${Date.now()}`);
    await page.goto(`/races/${raceId}`);
    await expect(page.getByRole("tab", { name: "計測" })).toBeVisible({
      timeout: 30_000,
    });
    await page.waitForTimeout(800);

    await page.getByRole("button", { name: "A地点" }).click();
    await page.getByRole("button", { name: "桜" }).click();
    await page.getByRole("button", { name: "梅" }).click();
    await page.getByRole("button", { name: "松" }).click();

    await expect(page.getByText("計測一覧")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("まだ計測がありません")).toHaveCount(0);
  });

  test("keeps team order fixed while measuring, then applies pass order next", async ({
    page,
  }) => {
    deviceId = await seedDeviceAsUser(page, `e2e順番_${Date.now()}`);
    await page.goto(`/races/${raceId}`);
    await expect(page.getByRole("tab", { name: "計測" })).toBeVisible({
      timeout: 30_000,
    });
    await page.waitForTimeout(800);

    const teamNamesInOrder = () =>
      page.locator("div.grid.grid-cols-2 button span.font-semibold").allTextContents();

    await page.getByRole("button", { name: "A地点" }).click();
    // Pass order reverse of display_order: 松 → 梅 → 桜
    await page.getByRole("button", { name: "松" }).click();
    await expect(page.getByRole("button", { name: /✓ 松/ })).toBeVisible();
    // Still display order during measure (桜, 梅, 松) — not reshuffled.
    await expect.poll(async () => teamNamesInOrder()).toEqual([
      "桜",
      "梅",
      "✓ 松",
    ]);

    await page.getByRole("button", { name: "梅" }).click();
    await page.getByRole("button", { name: "桜" }).click();
    await expect(page.getByText("計測一覧")).toBeVisible({ timeout: 15_000 });

    await page.getByRole("tab", { name: "計測" }).click();
    await page.getByRole("button", { name: "ゴール" }).click();
    // Next measurement adopts previous pass order: 松, 梅, 桜
    await expect.poll(async () => teamNamesInOrder()).toEqual([
      "松",
      "梅",
      "桜",
    ]);
  });
});
