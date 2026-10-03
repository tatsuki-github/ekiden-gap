import { expect, test } from "@playwright/test";
import {
  ADMIN_NAME,
  cleanupDevice,
  createRaceViaApi,
  createServiceClient,
  deleteRaceViaApi,
  futureIso,
  seedDeviceAsAdmin,
  seedDeviceAsUser,
} from "./helpers";

test.describe("admin create / edit race", () => {
  const createdRaceIds: string[] = [];
  let deviceId: string;

  test.afterEach(async () => {
    if (deviceId) await cleanupDevice(deviceId);
  });

  test.afterAll(async () => {
    for (const id of createdRaceIds) {
      await deleteRaceViaApi(id);
    }
  });

  test("admin can create a race from the home form", async ({ page }) => {
    deviceId = await seedDeviceAsAdmin(page);
    const raceName = `[e2e] 作成 ${Date.now()}`;

    await page.goto("/");
    await page.getByRole("button", { name: "新規作成" }).click();
    await expect(page.getByText("新しい大会を作成")).toBeVisible();

    await page.getByLabel("大会名").fill(raceName);
    await page.getByRole("radio", { name: /男子/ }).check();
    await page.getByPlaceholder("チーム 1").fill("北中");
    await page.getByPlaceholder("チーム 2").fill("南中");
    await page.getByRole("button", { name: "＋ チーム追加" }).click();
    await page.getByPlaceholder("チーム 3").fill("東中");
    await page.getByRole("button", { name: "大会を作成" }).click();

    await expect(page).toHaveURL(/\/races\/[0-9a-f-]+/, { timeout: 30_000 });
    await expect(page.getByText(raceName)).toBeVisible();

    const racePath = new URL(page.url()).pathname;
    const raceId = racePath.split("/").pop();
    if (raceId) createdRaceIds.push(raceId);
  });

  test("non-admin does not see create/edit controls", async ({ page }) => {
    const created = await createRaceViaApi({
      name: `[e2e] 非管理者 ${Date.now()}`,
      teams: ["甲", "乙"],
    });
    createdRaceIds.push(created.raceId);

    deviceId = await seedDeviceAsUser(page, "一般ユーザー");
    await page.goto("/");
    await expect(page.getByRole("button", { name: "新規作成" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "編集" })).toHaveCount(0);
  });

  test("admin can edit participation period", async ({ page }) => {
    const created = await createRaceViaApi({
      name: `[e2e] 編集 ${Date.now()}`,
      startsAt: futureIso(10),
      endsAt: futureIso(20),
      teams: ["西中", "東中"],
    });
    createdRaceIds.push(created.raceId);

    deviceId = await seedDeviceAsAdmin(page);
    await page.goto(`/races/${created.raceId}/edit`);
    await expect(page.getByText("大会を編集")).toBeVisible({ timeout: 30_000 });

    await page.locator("#participation-starts-at").fill("2030-01-15T09:00");
    await page.locator("#participation-ends-at").fill("2030-01-15T12:00");
    await page.getByRole("button", { name: "変更を保存" }).click();

    await expect(page).toHaveURL(new RegExp(`/races/${created.raceId}$`), {
      timeout: 30_000,
    });

    const supabase = createServiceClient();
    const { data } = await supabase
      .from("races")
      .select("participation_starts_at, participation_ends_at")
      .eq("id", created.raceId)
      .single();
    expect(data?.participation_starts_at).toBeTruthy();
    expect(data?.participation_ends_at).toBeTruthy();
    // datetime-local is wall time in Asia/Tokyo (playwright timezone).
    const start = new Date(data!.participation_starts_at as string);
    const tokyo = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Tokyo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hour12: false,
    }).formatToParts(start);
    const part = (type: string) =>
      tokyo.find((p) => p.type === type)?.value ?? "";
    expect(part("year")).toBe("2030");
    expect(part("month")).toBe("01");
    expect(part("day")).toBe("15");
    expect(Number(part("hour"))).toBe(9);
  });

  test("blanking an existing team name is rejected", async ({ page }) => {
    const created = await createRaceViaApi({
      name: `[e2e] 空チーム名 ${Date.now()}`,
      teams: ["残す", "消そうとする"],
    });
    createdRaceIds.push(created.raceId);

    deviceId = await seedDeviceAsAdmin(page);
    await page.goto(`/races/${created.raceId}/edit`);
    await expect(page.getByText("大会を編集")).toBeVisible({ timeout: 30_000 });

    // Race name + two teams are the first text inputs on the edit form.
    await page.locator('input[type="text"]').nth(2).fill("");
    await page.getByRole("button", { name: "変更を保存" }).click();
    await expect(
      page.getByText("チーム名を空にできません", { exact: false })
    ).toBeVisible();
    expect(page.url()).toContain("/edit");
  });

  test("admin profile name is recognized", async () => {
    expect(ADMIN_NAME).toBe("土山竜輝");
  });
});
