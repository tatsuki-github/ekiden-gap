import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { cleanupDevice, createServiceClient } from "./helpers";

const PROD = "https://ekiden-gap.tatsuki-tsuchiyama.workers.dev";
const MALE = "ebc863e5-be27-4497-8001-5892c54dc0be";
const ORIG = {
  participation_starts_at: "2026-10-14T02:00:00+00:00",
  participation_ends_at: "2026-10-14T04:00:00+00:00",
};

/**
 * Reproduces the 荒玉 mobile failure mode:
 * 1) datetime picker updates via input events (React state)
 * 2) scrolling / dismissing the picker reverts the DOM to the old value
 *    without another input event
 * 3) save must still persist the NEW period from React state
 */
test.describe("PRODUCTION 荒玉 DOM-revert after picker", () => {
  test.use({
    baseURL: PROD,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: "ja-JP",
    timezoneId: "Asia/Tokyo",
  });

  let deviceId: string;

  test.afterEach(async () => {
    const supabase = createServiceClient();
    await supabase.from("races").update(ORIG).eq("id", MALE);
    if (deviceId) await cleanupDevice(deviceId);
  });

  test("save keeps onInput period after DOM reverts (scroll-dismiss)", async ({
    page,
    context,
  }) => {
    const supabase = createServiceClient();
    await supabase.from("races").update(ORIG).eq("id", MALE);

    deviceId = randomUUID();
    await supabase.from("device_profiles").upsert({
      device_id: deviceId,
      name: "土山竜輝",
      updated_at: new Date().toISOString(),
    });
    await context.addCookies([
      {
        name: "ekiden_device_id",
        value: deviceId,
        domain: "ekiden-gap.tatsuki-tsuchiyama.workers.dev",
        path: "/",
      },
    ]);

    await page.goto(`${PROD}/races/${MALE}/edit`);
    await expect(page.getByRole("button", { name: "変更を保存" })).toBeVisible({
      timeout: 60_000,
    });

    // Picker commits new values through input/change (updates React state).
    await page.locator("#participation-starts-at").evaluate((el) => {
      const input = el as HTMLInputElement;
      input.value = "2039-05-20T09:00";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.locator("#participation-ends-at").evaluate((el) => {
      const input = el as HTMLInputElement;
      input.value = "2039-05-20T12:00";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });

    // Scroll the long 荒玉 form (15 teams) toward save — on real iOS this often
    // dismisses the picker. Simulate the cancelled picker reverting the DOM only.
    await page.getByText("定型コメント").scrollIntoViewIfNeeded();
    await page.locator("#participation-starts-at").evaluate((el) => {
      (el as HTMLInputElement).value = "2026-10-14T11:00";
    });
    await page.locator("#participation-ends-at").evaluate((el) => {
      (el as HTMLInputElement).value = "2026-10-14T13:00";
    });

    const pre = await page.evaluate(() => {
      const starts = document.getElementById(
        "participation-starts-at"
      ) as HTMLInputElement;
      const ends = document.getElementById(
        "participation-ends-at"
      ) as HTMLInputElement;
      return { starts: starts.value, ends: ends.value };
    });
    console.log("DOM_REVERTED", pre);
    expect(pre.starts).toBe("2026-10-14T11:00");

    page.on("request", (req) => {
      if (req.method() === "PATCH" && req.url().includes("/rest/v1/races")) {
        console.log("PATCH", req.postData());
      }
    });

    await page.getByRole("button", { name: "変更を保存" }).click();
    await expect(page).toHaveURL(new RegExp(`/races/${MALE}$`), {
      timeout: 90_000,
    });
    await expect(page.getByText("読み込み中…")).toHaveCount(0, {
      timeout: 90_000,
    });

    const { data } = await supabase
      .from("races")
      .select("participation_starts_at, participation_ends_at")
      .eq("id", MALE)
      .single();
    console.log("DB", data);

    // Must be the NEW picker values (09:00/12:00 JST), not the reverted DOM.
    expect(data?.participation_starts_at).toMatch(/^2039-05-20T00:00:00/);
    expect(data?.participation_ends_at).toMatch(/^2039-05-20T03:00:00/);

    await expect(
      page.getByText("参加期間: 2039年5月20日 9:00 〜 2039年5月20日 12:00", {
        exact: false,
      })
    ).toBeVisible({ timeout: 15_000 });
  });
});
