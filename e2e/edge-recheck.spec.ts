import { randomUUID } from "node:crypto";
import {
  test as base,
  expect,
  type Page,
  type BrowserContext,
} from "@playwright/test";
import {
  cleanupDevice,
  createRaceViaApi,
  createServiceClient,
  deleteRaceViaApi,
  seedDeviceAsUser,
} from "./helpers";

const baseURL =
  process.env.E2E_BASE_URL ??
  `http://localhost:${process.env.E2E_PORT ?? 3000}`;
const test = base.extend<{
  audit: { raceId: string; teamIds: string[]; devices: Set<string> };
}>({
  audit: async ({ page }, runFixture, info) => {
    const race = await createRaceViaApi({
      name: `[e2e-recheck] ${info.project.name} ${Date.now()}`,
      teams: ["再確認A", "再確認B", "再確認C"],
    });
    const device = await seedDeviceAsUser(page, `e2e-recheck-${Date.now()}`);
    const devices = new Set([device]);
    const updateErrors: string[] = [];
    const onConsole = (message: import("@playwright/test").ConsoleMessage) => {
      if (
        message.type() === "error" &&
        message.text().includes("Maximum update depth")
      )
        updateErrors.push(message.text());
    };
    page.on("console", onConsole);
    try {
      await runFixture({ ...race, devices });
    } finally {
      page.off("console", onConsole);
      try {
        await page.screenshot({
          path: info.outputPath("final-page.png"),
          fullPage: true,
        });
        await info.attach("final-body", {
          body: await page.locator("body").innerText(),
          contentType: "text/plain",
        });
        await info.attach("database-state", {
          body: JSON.stringify(await state(race.raceId)),
          contentType: "application/json",
        });
      } catch {
        /* Cleanup must also run after a timeout. */
      }
      await page.context().setOffline(false);
      await page.unrouteAll({ behavior: "ignoreErrors" });
      await page.goto("/").catch(() => {});
      await deleteRaceViaApi(race.raceId);
      for (const id of devices) await cleanupDevice(id);
      const { data, error } = await createServiceClient()
        .from("races")
        .select("id")
        .eq("id", race.raceId);
      expect(error).toBeNull();
      expect(data).toEqual([]);
      expect(updateErrors).toEqual([]);
    }
  },
});

async function state(raceId: string) {
  const db = createServiceClient();
  const sessions = await db
    .from("measurement_sessions")
    .select("*")
    .eq("race_id", raceId);
  if (sessions.error) throw sessions.error;
  const ids = (sessions.data ?? []).map((s) => s.id);
  const result = ids.length
    ? await db.from("measurement_records").select("*").in("session_id", ids)
    : { data: [], error: null };
  if (result.error) throw result.error;
  return { sessions: sessions.data ?? [], records: result.data ?? [] };
}

async function open(page: Page, raceId: string, practice = false) {
  await page.goto(`/races/${raceId}`);
  const tab = page.getByRole("tab", {
    name: practice ? "計測（練習）" : "計測",
    exact: true,
  });
  await expect(tab).toBeVisible();
  await tab.click();
  await page.getByRole("button", { name: "A地点", exact: true }).click();
}

async function disposeViewer(context: BrowserContext, viewer: Page) {
  try {
    await test.info().attach("viewer-body", {
      body: await viewer.locator("body").innerText(),
      contentType: "text/plain",
    });
    await viewer.screenshot({
      path: test.info().outputPath("viewer-final.png"),
      fullPage: true,
    });
  } finally {
    await context.close();
  }
}

test("simultaneous and repeated taps create one session with three unique records", async ({
  page,
  audit,
}) => {
  await open(page, audit.raceId);
  await page.evaluate(() => {
    const buttons = [...document.querySelectorAll<HTMLButtonElement>("button")];
    for (const name of ["再確認A", "再確認A", "再確認B", "再確認C"])
      buttons.find((b) => b.textContent?.trim() === name)?.click();
  });
  await expect(page.getByText("計測一覧", { exact: true })).toBeVisible();
  const saved = await state(audit.raceId);
  expect(saved.sessions).toHaveLength(1);
  expect(saved.sessions[0].status).toBe("completed");
  expect(saved.records).toHaveLength(3);
  expect(new Set(saved.records.map((r) => r.team_id)).size).toBe(3);
});

test("unsynced tap survives leaving via Home and returning", async ({
  page,
  audit,
}) => {
  await open(page, audit.raceId);
  await page.getByRole("button", { name: "再確認A", exact: true }).click();
  await expect
    .poll(() => state(audit.raceId).then((s) => s.records.length))
    .toBe(1);
  await page.route("**/rest/v1/measurement_records**", (r) =>
    r.request().method() === "POST" ? r.abort("failed") : r.continue(),
  );
  await page.getByRole("button", { name: "再確認B", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "再送", exact: true }),
  ).toBeVisible();
  await page.unrouteAll();
  await page.getByRole("link", { name: /ホーム/ }).click();
  await expect(page.getByText("大会を選んで参加")).toBeVisible();
  await page.goto(`/races/${audit.raceId}`);
  await page.getByRole("tab", { name: "表示", exact: true }).click();
  await expect(page.getByText("再確認B", { exact: true })).toBeVisible({
    timeout: 5000,
  });
});

test("reload during a live measurement preserves taps and closes the old session", async ({
  page,
  audit,
}) => {
  await open(page, audit.raceId);
  await page.getByRole("button", { name: "再確認A", exact: true }).click();
  await page.getByRole("button", { name: "再確認B", exact: true }).click();
  await expect
    .poll(() => state(audit.raceId).then((s) => s.records.length))
    .toBe(2);
  await page.reload();
  await page.getByRole("tab", { name: "表示", exact: true }).click();
  await expect(page.getByText("再確認A", { exact: true })).toBeVisible();
  await expect(page.getByText("再確認B", { exact: true })).toBeVisible();
  const saved = await state(audit.raceId);
  expect(saved.sessions).toHaveLength(1);
  expect(saved.sessions[0].status).toBe("completed");
});

test("history read failure must not claim there are no measurements", async ({
  page,
  audit,
}) => {
  await open(page, audit.raceId);
  await page.getByRole("button", { name: "再確認A", exact: true }).click();
  await page.getByRole("button", { name: "計測終了", exact: true }).click();
  await expect(page.getByText("計測一覧", { exact: true })).toBeVisible();
  await page.route("**/rest/v1/measurement_records**", (r) =>
    r.request().method() === "GET"
      ? r.fulfill({
          status: 503,
          contentType: "application/json",
          headers: {
            "access-control-allow-origin": "*",
            "access-control-expose-headers": "Retry-After",
            "retry-after": "0",
          },
          body: JSON.stringify({
            message: "temporary test outage",
            code: "TEST_UNAVAILABLE",
          }),
        })
      : r.continue(),
  );
  const finalFailure = page.waitForResponse(
    (r) =>
      r.status() === 503 &&
      r.url().includes("measurement_records") &&
      r.request().headers()["x-retry-count"] === "3",
  );
  await page.reload();
  await finalFailure;
  await page.getByRole("tab", { name: "表示", exact: true }).click();
  expect((await state(audit.raceId)).records).toHaveLength(1);
  await expect(
    page.getByText("まだ計測がありません", { exact: true }),
  ).toHaveCount(0, { timeout: 5000 });
  await expect(
    page.getByRole("alert").filter({ hasText: "計測一覧の取得に失敗" }),
  ).toBeVisible();
  await page.unrouteAll();
  // Realtime can finish a successful refresh as the retry button is clicked.
  // Accept that automatic recovery too, then assert the visible saved result.
  await page
    .getByRole("button", { name: "再読み込み", exact: true })
    .click({ timeout: 1000 })
    .catch(() => {});
  await expect(page.getByText("再確認A", { exact: true })).toBeVisible();
});

test("viewer catches up after its realtime connection is restored", async ({
  page,
  browser,
  audit,
}) => {
  const viewerContext = await browser.newContext({
    baseURL,
    locale: "ja-JP",
    timezoneId: "Asia/Tokyo",
    viewport: page.viewportSize() ?? undefined,
    userAgent: await page.evaluate(() => navigator.userAgent),
    isMobile: test.info().project.name.includes("mobile"),
    hasTouch: test.info().project.name.includes("mobile"),
  });
  const viewer = await viewerContext.newPage();
  audit.devices.add(
    await seedDeviceAsUser(viewer, `e2e-recheck-viewer-${Date.now()}`),
  );
  let subscriptions = 0;
  viewer.on("websocket", (socket) =>
    socket.on("framereceived", (event) => {
      const value = String(event.payload);
      if (
        value.includes("phx_reply") &&
        value.includes('"status":"ok"') &&
        value.includes("postgres_changes")
      )
        subscriptions++;
    }),
  );
  await viewer.addInitScript(() => {
    const tracked = window as unknown as { auditSockets: WebSocket[] };
    tracked.auditSockets = [];
    const Original = window.WebSocket;
    window.WebSocket = class extends Original {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        tracked.auditSockets.push(this);
      }
    };
  });
  try {
    await viewer.goto(`/races/${audit.raceId}`);
    await viewer.getByRole("tab", { name: "表示", exact: true }).click();
    await expect.poll(() => subscriptions).toBeGreaterThan(0);
    await viewer.waitForTimeout(1000); // Let initial snapshots finish before disconnecting.
    const before = subscriptions;
    await viewerContext.setOffline(true);
    await viewer.evaluate(() =>
      (window as unknown as { auditSockets: WebSocket[] }).auditSockets.forEach(
        (socket) => socket.close(),
      ),
    );
    await open(page, audit.raceId);
    await page.getByRole("button", { name: "再確認A", exact: true }).click();
    await page.getByRole("button", { name: "計測終了", exact: true }).click();
    await expect(page.getByText("計測一覧", { exact: true })).toBeVisible();
    await viewerContext.setOffline(false);
    await expect
      .poll(() => subscriptions, { timeout: 20000 })
      .toBeGreaterThan(before);
    await test.info().attach("reconnected-subscriptions", {
      body: JSON.stringify({ before, after: subscriptions }),
      contentType: "application/json",
    });
    let missing: unknown;
    try {
      await expect(viewer.getByText("再確認A", { exact: true })).toBeVisible({
        timeout: 5000,
      });
    } catch (error) {
      missing = error;
      await viewer.screenshot({
        path: test.info().outputPath("viewer-before-reload.png"),
        fullPage: true,
      });
      await test.info().attach("viewer-before-reload", {
        body: await viewer.locator("body").innerText(),
        contentType: "text/plain",
      });
      await viewer.reload();
      await viewer.getByRole("tab", { name: "表示", exact: true }).click();
      await expect(viewer.getByText("再確認A", { exact: true })).toBeVisible();
      await test.info().attach("reload-restores-result", {
        body: "true",
        contentType: "text/plain",
      });
    }
    if (missing) throw missing;
  } finally {
    await disposeViewer(viewerContext, viewer);
  }
});

test("live period ending closes the saved measurement before practice", async ({
  page,
  audit,
}) => {
  const endsAt = new Date(Date.now() - 60000 + 9000).toISOString();
  const result = await createServiceClient()
    .from("races")
    .update({ participation_ends_at: endsAt })
    .eq("id", audit.raceId);
  expect(result.error).toBeNull();
  await open(page, audit.raceId);
  await page.getByRole("button", { name: "再確認A", exact: true }).click();
  await expect
    .poll(() => state(audit.raceId).then((s) => s.records.length))
    .toBe(1);
  await expect(
    page.getByRole("tab", { name: "計測（練習）", exact: true }),
  ).toBeVisible();
  await expect
    .poll(() => state(audit.raceId).then((s) => s.sessions[0]?.status))
    .toBe("completed");
  expect((await state(audit.raceId)).records).toHaveLength(1);
});

test("practice transitions into live without persisting practice taps", async ({
  page,
  audit,
}) => {
  const startsAt = new Date(Date.now() + 9000).toISOString();
  const result = await createServiceClient()
    .from("races")
    .update({ participation_starts_at: startsAt })
    .eq("id", audit.raceId);
  expect(result.error).toBeNull();
  await open(page, audit.raceId, true);
  await page.getByRole("button", { name: "再確認A", exact: true }).click();
  await expect(page.getByRole("button", { name: /✓ 再確認A/ })).toBeVisible();
  await expect(
    page.getByRole("tab", { name: "計測", exact: true }),
  ).toBeVisible();
  expect((await state(audit.raceId)).records).toHaveLength(0);
  await expect(
    page.getByRole("button", { name: "再確認A", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "再確認A", exact: true }).click();
  await page.getByRole("button", { name: "計測終了", exact: true }).click();
  await expect(page.getByText("計測一覧", { exact: true })).toBeVisible();
  expect((await state(audit.raceId)).records).toHaveLength(1);
});

test("temporary race read failure must not be reported as nonexistent", async ({
  page,
  audit,
}) => {
  await page.route("**/rest/v1/races**", (r) =>
    r.request().method() === "GET"
      ? r.fulfill({
          status: 503,
          contentType: "application/json",
          headers: {
            "access-control-allow-origin": "*",
            "access-control-expose-headers": "Retry-After",
            "retry-after": "0",
          },
          body: JSON.stringify({
            message: "temporary test outage",
            code: "TEST_UNAVAILABLE",
          }),
        })
      : r.continue(),
  );
  const finalFailure = page.waitForResponse(
    (r) =>
      r.status() === 503 &&
      r.url().includes("/races?") &&
      r.request().headers()["x-retry-count"] === "3",
  );
  await page.goto(`/races/${audit.raceId}`);
  await finalFailure;
  await expect(page.locator("body")).toContainText(
    /大会が見つかりません|失敗|エラー/,
  );
  const visibleState = page.getByText("大会が見つかりません", { exact: true });
  await expect(visibleState).toHaveCount(0, { timeout: 5000 });
  await expect(
    page.getByRole("alert").filter({ hasText: "大会の取得に失敗" }),
  ).toBeVisible();
  await page.unrouteAll();
  await page.getByRole("button", { name: "再読み込み", exact: true }).click();
  await expect(
    page.getByRole("tab", { name: "計測", exact: true }),
  ).toBeVisible();
});

test("failed record read must not delete a stale session containing saved records", async ({
  page,
  audit,
}) => {
  const db = createServiceClient();
  const owner = await db
    .from("observers")
    .insert({
      id: randomUUID(),
      race_id: audit.raceId,
      name: `e2e-recheck-stale-${Date.now()}`,
    })
    .select("id")
    .single();
  expect(owner.error).toBeNull();
  const old = new Date(Date.now() - 120000).toISOString();
  const session = await db
    .from("measurement_sessions")
    .insert({
      id: randomUUID(),
      race_id: audit.raceId,
      observer_id: owner.data!.id,
      location_memo: "以前の地点",
      status: "measuring",
      created_at: old,
      last_seen_at: old,
    })
    .select("id")
    .single();
  expect(session.error).toBeNull();
  const record = await db.from("measurement_records").insert({
    session_id: session.data!.id,
    team_id: audit.teamIds[0],
    measured_at_ms: Date.now() - 120000,
  });
  expect(record.error).toBeNull();
  expect((await state(audit.raceId)).records).toHaveLength(1);
  await page.route("**/rest/v1/measurement_records**", (r) =>
    r.request().method() === "GET"
      ? r.fulfill({
          status: 503,
          contentType: "application/json",
          headers: {
            "access-control-allow-origin": "*",
            "access-control-expose-headers": "Retry-After",
            "retry-after": "0",
          },
          body: JSON.stringify({
            message: "temporary test outage",
            code: "TEST_UNAVAILABLE",
          }),
        })
      : r.continue(),
  );
  let deleteRequests = 0;
  page.on("request", (request) => {
    if (
      request.method() === "DELETE" &&
      request.url().includes("measurement_sessions")
    )
      deleteRequests++;
  });
  await page.goto(`/races/${audit.raceId}`);
  await page.getByRole("tab", { name: "表示", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "計測一覧の取得に失敗" }),
  ).toBeVisible();
  expect(deleteRequests).toBe(0);
  const after = await state(audit.raceId);
  expect(after.records).toHaveLength(1);
  expect(after.sessions).toHaveLength(1);
  await page.unrouteAll();
  await page.getByRole("button", { name: "再読み込み", exact: true }).click();
  await expect(page.getByText("再確認A", { exact: true })).toBeVisible();
  expect((await state(audit.raceId)).records).toHaveLength(1);
});

test("Home waits for saving and stays on the race when saving fails", async ({
  page,
  audit,
}) => {
  await open(page, audit.raceId);
  await page.getByRole("button", { name: "再確認A", exact: true }).click();
  await expect
    .poll(() => state(audit.raceId).then((s) => s.records.length))
    .toBe(1);
  await page.route("**/rest/v1/measurement_records**", (r) =>
    r.request().method() === "POST" ? r.abort("failed") : r.continue(),
  );
  await page.getByRole("button", { name: "再確認B", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "再送", exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "表示", exact: true }).click();
  await page.getByRole("link", { name: /ホーム/ }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "計測の保存に失敗" }),
  ).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/races/${audit.raceId}$`));
  await expect(page.getByRole("button", { name: /✓ 再確認B/ })).toBeVisible();
  await page.unrouteAll();
  await page.getByRole("link", { name: /ホーム/ }).click();
  await expect(
    page.getByText("大会を選んで参加", { exact: true }),
  ).toBeVisible();
  const saved = await state(audit.raceId);
  expect(saved.records).toHaveLength(2);
  expect(saved.sessions.map((s) => s.status)).toEqual(["completed"]);
});

test("history read failure preserves cached results until a successful retry", async ({
  page,
  audit,
}) => {
  await open(page, audit.raceId);
  await page.getByRole("button", { name: "再確認A", exact: true }).click();
  await page.getByRole("button", { name: "計測終了", exact: true }).click();
  await expect(page.getByText("計測一覧", { exact: true })).toBeVisible();
  await expect(page.getByText("再確認A", { exact: true })).toBeVisible();
  await page.route("**/rest/v1/measurement_sessions**", (r) =>
    r.request().method() === "GET"
      ? r.fulfill({
          status: 503,
          contentType: "application/json",
          headers: {
            "access-control-allow-origin": "*",
            "access-control-expose-headers": "Retry-After",
            "retry-after": "0",
          },
          body: JSON.stringify({
            message: "temporary test outage",
            code: "TEST_UNAVAILABLE",
          }),
        })
      : r.continue(),
  );
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(
    page.getByRole("alert").filter({ hasText: "計測一覧の取得に失敗" }),
  ).toBeVisible();
  await expect(page.getByText("再確認A", { exact: true })).toBeVisible();
  await expect(
    page.getByText("まだ計測がありません", { exact: true }),
  ).toHaveCount(0);
  await page.unrouteAll();
  await page.getByRole("button", { name: "再読み込み", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "計測一覧の取得に失敗" }),
  ).toHaveCount(0);
  await expect(page.getByText("再確認A", { exact: true })).toBeVisible();
});
