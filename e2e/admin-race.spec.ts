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
  tokyoLocalInputHoursFromNow,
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
    // Japan 09:00 / 12:00 must persist as 00:00Z / 03:00Z regardless of host TZ.
    expect(data?.participation_starts_at).toMatch(/^2030-01-15T00:00:00/);
    expect(data?.participation_ends_at).toMatch(/^2030-01-15T03:00:00/);

    await page.goto("/");
    await expect(
      page.getByText("2030年1月15日 9:00 〜 2030年1月15日 12:00", {
        exact: false,
      })
    ).toBeVisible({ timeout: 15_000 });

    // Re-open edit and confirm the inputs show the saved Japan-time values.
    await page.goto(`/races/${created.raceId}/edit`);
    await expect(page.getByText("大会を編集")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("#participation-starts-at")).toHaveValue(
      "2030-01-15T09:00"
    );
    await expect(page.locator("#participation-ends-at")).toHaveValue(
      "2030-01-15T12:00"
    );
  });

  test("saved period appears on race page header and home", async ({
    page,
  }) => {
    const created = await createRaceViaApi({
      name: `[e2e] 期間表示 ${Date.now()}`,
      startsAt: futureIso(10),
      endsAt: futureIso(20),
      teams: ["甲", "乙"],
    });
    createdRaceIds.push(created.raceId);

    deviceId = await seedDeviceAsAdmin(page);
    await page.goto(`/races/${created.raceId}/edit`);
    await expect(page.getByRole("button", { name: "変更を保存" })).toBeVisible({
      timeout: 30_000,
    });

    await page.locator("#participation-starts-at").fill("2030-03-20T08:00");
    await page.locator("#participation-ends-at").fill("2030-03-20T11:00");
    await page.getByRole("button", { name: "変更を保存" }).click();
    await expect(page).toHaveURL(new RegExp(`/races/${created.raceId}$`), {
      timeout: 30_000,
    });

    await expect(
      page.getByText("参加期間: 2030年3月20日 8:00 〜 2030年3月20日 11:00", {
        exact: false,
      })
    ).toBeVisible({ timeout: 15_000 });

    await page.goto("/");
    await expect(
      page.getByText("2030年3月20日 8:00 〜 2030年3月20日 11:00", {
        exact: false,
      })
    ).toBeVisible({ timeout: 15_000 });
  });

  test("DOM revert after onInput still saves new period (荒玉 scroll case)", async ({
    page,
  }) => {
    // Long forms: dismissing a mobile datetime picker can revert the DOM to the
    // old value — sometimes with a late change event that overwrites React state.
    const created = await createRaceViaApi({
      name: `[e2e] DOM revert ${Date.now()}`,
      startsAt: "2026-10-14T02:00:00.000Z",
      endsAt: "2026-10-14T04:00:00.000Z",
      teams: Array.from({ length: 15 }, (_, i) => `校${i + 1}`),
    });
    createdRaceIds.push(created.raceId);

    deviceId = await seedDeviceAsAdmin(page);
    await page.goto(`/races/${created.raceId}/edit`);
    await expect(page.getByRole("button", { name: "変更を保存" })).toBeVisible({
      timeout: 30_000,
    });

    await page.locator("#participation-starts-at").focus();
    await page.locator("#participation-starts-at").evaluate((el) => {
      const input = el as HTMLInputElement;
      input.value = "2039-05-20T09:00";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.locator("#participation-ends-at").focus();
    await page.locator("#participation-ends-at").evaluate((el) => {
      const input = el as HTMLInputElement;
      input.value = "2039-05-20T12:00";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });

    await page.getByText("定型コメント").scrollIntoViewIfNeeded();
    // Revert DOM + late change/input (mobile picker cancel on scroll-to-save).
    await page.locator("#participation-starts-at").evaluate((el) => {
      const input = el as HTMLInputElement;
      input.value = "2026-10-14T11:00";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.locator("#participation-ends-at").evaluate((el) => {
      const input = el as HTMLInputElement;
      input.value = "2026-10-14T13:00";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });

    await page.getByRole("button", { name: "変更を保存" }).click();
    await expect(page).toHaveURL(new RegExp(`/races/${created.raceId}$`), {
      timeout: 60_000,
    });

    const supabase = createServiceClient();
    const { data } = await supabase
      .from("races")
      .select("participation_starts_at, participation_ends_at")
      .eq("id", created.raceId)
      .single();
    expect(data?.participation_starts_at).toMatch(/^2039-05-20T00:00:00/);
    expect(data?.participation_ends_at).toMatch(/^2039-05-20T03:00:00/);
  });

  test("soft-nav reopen after save shows new period (not stale form)", async ({
    page,
  }) => {
    const created = await createRaceViaApi({
      name: `[e2e] softnav期間 ${Date.now()}`,
      startsAt: "2026-10-14T02:00:00.000Z",
      endsAt: "2026-10-14T04:00:00.000Z",
      teams: ["西", "東"],
    });
    createdRaceIds.push(created.raceId);

    deviceId = await seedDeviceAsAdmin(page);
    await page.goto("/");
    await page
      .locator("li")
      .filter({ hasText: `[e2e] softnav期間` })
      .getByRole("link", { name: "編集" })
      .click();
    await expect(page.getByRole("button", { name: "変更を保存" })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.locator("#participation-starts-at")).toHaveValue(
      "2026-10-14T11:00"
    );

    await page.locator("#participation-starts-at").fill("2035-06-01T09:00");
    await page.locator("#participation-ends-at").fill("2035-06-01T12:00");
    await page.getByRole("button", { name: "変更を保存" }).click();
    await expect(page).toHaveURL(new RegExp(`/races/${created.raceId}$`), {
      timeout: 60_000,
    });
    await expect(
      page.getByText("参加期間: 2035年6月1日 9:00 〜 2035年6月1日 12:00", {
        exact: false,
      })
    ).toBeVisible({ timeout: 15_000 });

    await page.getByRole("link", { name: /ホーム/ }).click();
    await page
      .locator("li")
      .filter({ hasText: `[e2e] softnav期間` })
      .getByRole("link", { name: "編集" })
      .click();
    await expect(page.locator("#participation-starts-at")).toHaveValue(
      "2035-06-01T09:00",
      { timeout: 30_000 }
    );
    await expect(page.locator("#participation-ends-at")).toHaveValue(
      "2035-06-01T12:00"
    );
  });

  test("editing period to include now leaves practice mode", async ({
    page,
  }) => {
    const created = await createRaceViaApi({
      name: `[e2e] 期間モード ${Date.now()}`,
      startsAt: futureIso(24),
      endsAt: futureIso(48),
      teams: ["A", "B"],
    });
    createdRaceIds.push(created.raceId);

    deviceId = await seedDeviceAsAdmin(page);
    await page.goto(`/races/${created.raceId}/edit`);
    await expect(page.getByRole("button", { name: "変更を保存" })).toBeVisible({
      timeout: 30_000,
    });

    await page
      .locator("#participation-starts-at")
      .fill(tokyoLocalInputHoursFromNow(-1));
    await page
      .locator("#participation-ends-at")
      .fill(tokyoLocalInputHoursFromNow(2));
    await page.getByRole("button", { name: "変更を保存" }).click();
    await expect(page).toHaveURL(new RegExp(`/races/${created.raceId}$`), {
      timeout: 60_000,
    });

    await expect(page.getByRole("tab", { name: "計測", exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("tab", { name: "計測（練習）" })).toHaveCount(0);
    await expect(page.getByText("練習計測モード")).toHaveCount(0);
  });

  test("save works when period inputs include minutes (many teams)", async ({
    page,
  }) => {
    // Mobile pickers often leave non-zero minutes. step=3600 used to block
    // submit with no UI change — especially on long forms like 荒玉 (15 teams).
    const created = await createRaceViaApi({
      name: `[e2e] 分付き期間 ${Date.now()}`,
      startsAt: futureIso(10),
      endsAt: futureIso(20),
      teams: Array.from({ length: 15 }, (_, i) => `校${i + 1}`),
    });
    createdRaceIds.push(created.raceId);

    deviceId = await seedDeviceAsAdmin(page);
    await page.goto(`/races/${created.raceId}/edit`);
    await expect(page.getByRole("button", { name: "変更を保存" })).toBeVisible({
      timeout: 30_000,
    });

    // Dispatch input so React state tracks picker values (DOM-only set is not enough).
    await page.locator("#participation-starts-at").evaluate((el) => {
      const input = el as HTMLInputElement;
      input.value = "2030-02-01T09:30";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.locator("#participation-ends-at").evaluate((el) => {
      const input = el as HTMLInputElement;
      input.value = "2030-02-01T12:45";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });

    await page.getByRole("button", { name: "変更を保存" }).click();
    await expect(page).toHaveURL(new RegExp(`/races/${created.raceId}$`), {
      timeout: 60_000,
    });

    const supabase = createServiceClient();
    const { data } = await supabase
      .from("races")
      .select("participation_starts_at, participation_ends_at")
      .eq("id", created.raceId)
      .single();
    // Minutes are preserved (09:30/12:45 JST → 00:30/03:45 UTC).
    expect(data?.participation_starts_at).toMatch(/^2030-02-01T00:30:00/);
    expect(data?.participation_ends_at).toMatch(/^2030-02-01T03:45:00/);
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
    const saveButton = page.getByRole("button", { name: "変更を保存" });
    await saveButton.click();
    await expect(
      page.getByText("チーム名を空にできません", { exact: false })
    ).toBeVisible();
    expect(page.url()).toContain("/edit");
    // Validation failures must leave the save button pressable.
    await expect(saveButton).toBeEnabled();
    await expect(saveButton).toHaveText("変更を保存");
  });

  test("admin profile name is recognized", async () => {
    expect(ADMIN_NAME).toBe("土山竜輝");
  });
});
