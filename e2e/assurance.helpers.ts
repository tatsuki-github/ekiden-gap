import { randomUUID } from "node:crypto";
import {
  test as base,
  expect,
  type Page,
  type BrowserContext,
} from "@playwright/test";
import {
  createRaceViaApi,
  createServiceClient,
  deleteRaceViaApi,
  cleanupDevice,
  seedDeviceAsUser,
} from "./helpers";

export const baseURL =
  process.env.E2E_BASE_URL ??
  `http://localhost:${process.env.E2E_PORT ?? 3000}`;
export const labels = ["信頼性A", "信頼性B", "信頼性C", "信頼性D", "信頼性E"];
export type Audit = {
  raceId: string;
  teamIds: string[];
  deviceId: string;
  devices: Set<string>;
  races: Set<string>;
  contexts: Set<BrowserContext>;
  actor: (name?: string) => Promise<Page>;
};

export const test = base.extend<{ audit: Audit }>({
  audit: async ({ page, browser }, run, info) => {
    const race = await createRaceViaApi({
      name: `[e2e-assurance] ${info.project.name} ${Date.now()} ${randomUUID()}`,
      teams: labels,
    });
    const deviceId = await seedDeviceAsUser(
      page,
      `e2e-assurance-${Date.now()}`,
    );
    const devices = new Set([deviceId]);
    const races = new Set([race.raceId]);
    const contexts = new Set<BrowserContext>();
    const errors: string[] = [];
    const onError = (error: Error) => errors.push(error.message);
    page.on("pageerror", onError);
    const actor = async (name = `e2e-assurance-actor-${Date.now()}`) => {
      const mobile =
        info.project.name.includes("mobile") ||
        info.project.name.includes("iphone");
      const context = await browser.newContext({
        baseURL,
        locale: "ja-JP",
        timezoneId: "Asia/Tokyo",
        viewport: page.viewportSize() ?? undefined,
        userAgent: await page.evaluate(() => navigator.userAgent),
        isMobile: mobile && browser.browserType().name() !== "firefox",
        hasTouch: mobile,
      });
      contexts.add(context);
      const actorPage = await context.newPage();
      devices.add(await seedDeviceAsUser(actorPage, name));
      return actorPage;
    };
    try {
      await run({ ...race, deviceId, devices, races, contexts, actor });
    } finally {
      page.off("pageerror", onError);
      try {
        await page.screenshot({
          path: info.outputPath("final-page.png"),
          fullPage: true,
        });
        await info.attach("page-body", {
          body: await page.locator("body").innerText(),
          contentType: "text/plain",
        });
        await info.attach("database-state", {
          body: JSON.stringify(await state(race.raceId)),
          contentType: "application/json",
        });
        await info.attach("page-errors", {
          body: JSON.stringify(errors),
          contentType: "application/json",
        });
      } catch {
        /* Cleanup is still required after an interrupted page. */
      }
      await page.context().setOffline(false);
      await page.unrouteAll({ behavior: "ignoreErrors" });
      for (const context of contexts) await context.close();
      for (const tab of page.context().pages())
        if (tab !== page) await tab.close();
      await page.goto("/").catch(() => {});
      for (const id of races) await deleteRaceViaApi(id);
      for (const id of devices) await cleanupDevice(id);
      const check = await createServiceClient()
        .from("races")
        .select("id")
        .in("id", [...races]);
      expect(check.error).toBeNull();
      expect(check.data).toEqual([]);
    }
  },
});

export async function state(raceId: string) {
  const db = createServiceClient();
  const sessions = await db
    .from("measurement_sessions")
    .select("*")
    .eq("race_id", raceId);
  if (sessions.error) throw sessions.error;
  const ids = (sessions.data ?? []).map((s) => s.id);
  const records = ids.length
    ? await db.from("measurement_records").select("*").in("session_id", ids)
    : { data: [], error: null };
  if (records.error) throw records.error;
  return { sessions: sessions.data ?? [], records: records.data ?? [] };
}

export async function ready(page: Page, raceId: string, practice = false) {
  await page.goto(`${baseURL}/races/${raceId}`);
  const tab = page.getByRole("tab", {
    name: practice ? "計測（練習）" : "計測",
    exact: true,
  });
  await expect(tab).toBeVisible();
  await tab.click();
  await tap(page, "A地点");
}

export async function tap(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  if (
    test.info().project.name.includes("mobile") ||
    test.info().project.name.includes("iphone")
  )
    await button.tap();
  else await button.click();
}

export async function recordCount(raceId: string, count: number) {
  await expect
    .poll(() => state(raceId).then((s) => s.records.length))
    .toBe(count);
}

export { expect, createServiceClient, createRaceViaApi };
