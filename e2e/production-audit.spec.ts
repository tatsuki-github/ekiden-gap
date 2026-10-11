import { test as base, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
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
  audit: { raceId: string; teamIds: string[]; deviceId: string };
}>({
  audit: async ({ page, browserName }, runFixture, testInfo) => {
    const deviceId = randomUUID();
    const race = await createRaceViaApi({
      name: `[e2e-audit] ${testInfo.project.name} ${Date.now()}`,
      teams: ["監査A", "監査B", "監査C"],
    });
    const devices = new Set<string>([deviceId]);
    await page.context().addCookies([
      {
        name: "ekiden_device_id",
        value: deviceId,
        domain: new URL(baseURL).hostname,
        path: "/",
      },
    ]);
    const errors: Array<{ message: string; at: number }> = [];
    const canceled: Array<{ url: string; at: number }> = [];
    const navigations: number[] = [];
    const started: Array<{ url: string; at: number }> = [];
    const onPageError = (error: Error) =>
      errors.push({ message: error.message, at: Date.now() });
    const onFailed = (request: import("@playwright/test").Request) =>
      canceled.push({
        url: request.url().replace(/^https?:\/\//, "/"),
        at: Date.now(),
      });
    const onRequest = (request: import("@playwright/test").Request) => {
      started.push({
        url: request.url().replace(/^https?:\/\//, "/"),
        at: Date.now(),
      });
      if (request.isNavigationRequest()) navigations.push(Date.now());
    };
    page.on("requestfailed", onFailed);
    page.on("request", onRequest);
    page.on("pageerror", onPageError);
    try {
      await runFixture({ ...race, deviceId });
    } finally {
      // Cleanup navigation can cancel WebKit prefetches. Assert errors from
      // the tested user flow, rather than from fixture teardown.
      page.off("pageerror", onPageError);
      page.off("requestfailed", onFailed);
      page.off("request", onRequest);
      try {
        await testInfo.attach("failure-page", {
          body: await page.screenshot({
            path: testInfo.outputPath("final-page.png"),
            fullPage: true,
          }),
          contentType: "image/png",
        });
        await testInfo.attach("failure-body", {
          body: await page.locator("body").innerText(),
          contentType: "text/plain",
        });
        await testInfo.attach("failure-db-records", {
          body: JSON.stringify(await records(race.raceId)),
          contentType: "application/json",
        });
      } catch {
        /* A timed-out page may already have closed; cleanup still runs. */
      }
      for (const cookie of await page.context().cookies())
        if (cookie.name === "ekiden_device_id") devices.add(cookie.value);
      await testInfo.attach("page-errors", {
        body: JSON.stringify(errors),
        contentType: "application/json",
      });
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
      // WebKit emits native access-control page errors for requests canceled by
      // navigation/offline emulation, even when fetch rejection is handled.
      // Exclude only messages matched to a started/failed request at a navigation boundary
      // (or this test's explicit outage); retain all unrelated JS/CORS errors.
      const unexpected = errors.filter((error) => {
        if (
          browserName !== "webkit" ||
          !error.message.endsWith("due to access control checks.")
        )
          return true;
        const request = [...canceled, ...started].find(
          (request) =>
            error.message.includes(request.url) &&
            Math.abs(error.at - request.at) < 5000,
        );
        const boundary =
          navigations.some((at) => Math.abs(error.at - at) < 1500) ||
          testInfo.annotations.some(
            (a) => a.type === "intentional-network-outage",
          );
        return !request || !boundary;
      });
      await testInfo.attach("canceled-network-requests", {
        body: JSON.stringify({ canceled, navigations, started }),
        contentType: "application/json",
      });
      expect(unexpected).toEqual([]);
    }
  },
});

async function join(
  page: Page,
  raceId: string,
  name = `e2e-audit-${Date.now()}`,
) {
  await page.goto(`/races/${raceId}`);
  await page.getByLabel("計測者名", { exact: true }).fill(name);
  await page.getByRole("button", { name: "参加する", exact: true }).click();
  await expect(
    page.getByRole("tab", { name: "計測", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "A地点", exact: true }).click();
}

async function records(raceId: string) {
  const db = createServiceClient();
  const { data: sessions, error } = await db
    .from("measurement_sessions")
    .select("id,status")
    .eq("race_id", raceId);
  if (error) throw error;
  if (!sessions?.length) return [];
  const result = await db
    .from("measurement_records")
    .select("*")
    .in(
      "session_id",
      sessions.map((s) => s.id),
    );
  if (result.error) throw result.error;
  return result.data ?? [];
}

test("fresh participant: validation, help images, reload, layout", async ({
  page,
  audit,
}) => {
  await page.goto(`/races/${audit.raceId}`);
  await page.getByRole("button", { name: "参加する", exact: true }).click();
  await expect(page.getByText("計測者名を入力してください")).toBeVisible();
  await page.getByRole("button", { name: "使い方を見る" }).click();
  const dialog = page.getByRole("dialog", { name: "使い方" });
  await expect(dialog).toBeVisible();
  for (const image of await dialog.locator("img").all()) {
    await image.scrollIntoViewIfNeeded();
    await expect
      .poll(() =>
        image.evaluate(
          (element) =>
            (element as HTMLImageElement).complete &&
            (element as HTMLImageElement).naturalWidth > 0,
        ),
      )
      .toBe(true);
  }
  await dialog.getByRole("button", { name: "閉じる" }).last().click();
  await page.getByLabel("計測者名", { exact: true }).fill("監査参加者");
  await page.getByRole("button", { name: "参加する", exact: true }).click();
  await expect(page.getByText("計測者: 監査参加者")).toBeVisible();
  await page.reload();
  await expect(page.getByText("計測者: 監査参加者")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("anonymous participant can rename and persist name", async ({
  page,
  audit,
}) => {
  await page.goto(`/races/${audit.raceId}`);
  await page.getByRole("button", { name: "匿名で参加", exact: true }).click();
  await expect(page.getByText("計測者: 匿名", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "名前を設定", exact: true }).click();
  await page.getByLabel("計測者名", { exact: true }).fill("匿名から監査");
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(
    page.getByText("計測者: 匿名から監査", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByText("計測者: 匿名から監査")).toBeVisible();
});

test("result editing and confirmed deletion persist", async ({
  page,
  audit,
}) => {
  await join(page, audit.raceId);
  await page.getByRole("button", { name: "監査A", exact: true }).click();
  await expect.poll(() => records(audit.raceId).then((r) => r.length)).toBe(1);
  await page.getByRole("button", { name: "計測終了", exact: true }).click();
  const result = page.locator('[id^="session-"]');
  await result.getByRole("button", { name: "編集", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "編集", exact: true });
  await dialog.getByLabel("コメント", { exact: true }).fill("監査コメント保存");
  await dialog.getByRole("button", { name: "変更を保存", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByText("監査コメント保存", { exact: false }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole("tab", { name: "表示", exact: true }).click();
  await expect(
    page.getByText("監査コメント保存", { exact: false }),
  ).toBeVisible();
  await result.getByRole("button", { name: "削除", exact: true }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "キャンセル", exact: true })
    .click();
  await expect(result).toHaveCount(1);
  await result.getByRole("button", { name: "削除", exact: true }).click();
  await page.getByRole("button", { name: "削除する", exact: true }).click();
  await expect(result).toHaveCount(0);
  await page.reload();
  await page.getByRole("tab", { name: "表示", exact: true }).click();
  await expect(result).toHaveCount(0);
  expect(await records(audit.raceId)).toHaveLength(0);
});

test("second independent device receives realtime results", async ({
  page,
  browser,
  audit,
}) => {
  const viewerContext = await browser.newContext({
    locale: "ja-JP",
    timezoneId: "Asia/Tokyo",
  });
  const viewer = await viewerContext.newPage();
  const viewerId = await seedDeviceAsUser(viewer, `監査閲覧${Date.now()}`);
  try {
    await viewer.goto(`${baseURL}/races/${audit.raceId}`);
    await viewer.getByRole("tab", { name: "表示", exact: true }).click();
    await join(page, audit.raceId);
    await page.getByRole("button", { name: "監査A", exact: true }).click();
    await expect(viewer.getByText("監査A", { exact: true })).toBeVisible();
    await expect(viewer.getByText("計測中", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "計測終了", exact: true }).click();
    await expect(viewer.getByText("計測中", { exact: true })).toHaveCount(0);
    await expect(viewer.getByText("監査A", { exact: true })).toBeVisible();
  } finally {
    await viewerContext.close();
    await cleanupDevice(viewerId);
  }
});

test("failed first tap can be retried after reconnect", async ({
  page,
  audit,
}) => {
  await join(page, audit.raceId);
  await page.waitForLoadState("networkidle");
  test.info().annotations.push({
    type: "intentional-network-outage",
    description: "Offline first tap and recovery",
  });
  await page.context().setOffline(true);
  await page.getByRole("button", { name: "監査A", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "再送", exact: true }),
  ).toBeVisible();
  await page.context().setOffline(false);
  await page.getByRole("button", { name: "再送", exact: true }).click();
  await expect.poll(() => records(audit.raceId).then((r) => r.length)).toBe(1);
  await page.getByRole("button", { name: "計測終了", exact: true }).click();
  await page.reload();
  await page.getByRole("tab", { name: "表示", exact: true }).click();
  await expect(page.getByText("監査A", { exact: true })).toBeVisible();
});

test("unsynced tap must not silently disappear after completing", async ({
  page,
  audit,
}) => {
  await join(page, audit.raceId);
  await page.getByRole("button", { name: "監査A", exact: true }).click();
  await expect.poll(() => records(audit.raceId).then((r) => r.length)).toBe(1);
  await page.route("**/rest/v1/measurement_records**", (route) =>
    route.request().method() === "POST"
      ? route.abort("failed")
      : route.continue(),
  );
  await page.getByRole("button", { name: "監査B", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "再送", exact: true }),
  ).toBeVisible();
  await page.unrouteAll();
  await page.getByRole("button", { name: "計測終了", exact: true }).click();
  await expect(
    page.locator('[id^="session-"]').getByText("監査B", { exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath("before-reload.png"),
    fullPage: true,
  });
  await page.reload();
  await page.getByRole("tab", { name: "表示", exact: true }).click();
  await expect(
    page.locator('[id^="session-"]').getByText("監査B", { exact: true }),
  ).toBeVisible({ timeout: 5000 });
});

test("undo during delayed record insert must remove the database record", async ({
  page,
  audit,
}) => {
  await join(page, audit.raceId);
  await page.getByRole("button", { name: "監査A", exact: true }).click();
  await expect.poll(() => records(audit.raceId).then((r) => r.length)).toBe(1);
  let release!: () => void;
  let intercepted = false;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/rest/v1/measurement_records**", async (route) => {
    if (route.request().method() === "POST") {
      intercepted = true;
      await gate;
    }
    await route.continue();
  });
  try {
    await page.getByRole("button", { name: "監査B", exact: true }).click();
    await expect.poll(() => intercepted).toBe(true);
    const deleted = page.waitForResponse(
      (response) =>
        response.request().method() === "DELETE" &&
        response.url().includes("measurement_records"),
      { timeout: 10000 },
    );
    await page
      .getByRole("button", { name: "直前の入力を取り消す", exact: true })
      .click();
    await expect(
      page.getByText("取り消しを保存中…", { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /✓ 監査B/ })).toBeDisabled();
    const inserted = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        response.url().includes("measurement_records"),
      { timeout: 10000 },
    );
    release();
    await inserted;
    await deleted;
    await expect(
      page.getByRole("button", { name: "監査B", exact: true }),
    ).toBeEnabled();
    await page.getByRole("tab", { name: "表示", exact: true }).click();
    expect(await records(audit.raceId)).toHaveLength(1);
  } finally {
    release();
  }
});

test("administrator display-name controls remain supported", async ({
  page,
  audit,
}) => {
  await join(page, audit.raceId, "一般の監査参加者");
  await page.getByRole("button", { name: "編集", exact: true }).click();
  await page.getByLabel("計測者名", { exact: true }).fill("土山竜輝");
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(
    page.getByText("計測者: 土山竜輝", { exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: /ホーム/ }).click();
  await expect(page.getByText("大会を選んで参加")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "新規作成", exact: true }),
  ).toBeVisible();
});

test("nonexistent race recovers to home", async ({ page, audit }) => {
  await page.goto(`/races/${randomUUID()}`);
  await expect(
    page.getByText("大会が見つかりません", { exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: /ホーム/ }).click();
  await expect(page.getByText("大会を選んで参加")).toBeVisible();
  await expect(
    page.locator("li").filter({ hasText: audit.raceId }),
  ).toHaveCount(0);
});

test("failed completion retains taps and retries with original timestamps", async ({
  page,
  audit,
}) => {
  await join(page, audit.raceId);
  await page.getByRole("button", { name: "監査A", exact: true }).click();
  await expect.poll(() => records(audit.raceId).then((r) => r.length)).toBe(1);
  let failedTap: { id: string; measured_at_ms: number } | undefined;
  await page.route("**/rest/v1/measurement_records**", (route) => {
    if (route.request().method() === "POST") {
      failedTap = route.request().postDataJSON();
      return route.abort("failed");
    }
    return route.continue();
  });
  await page.getByRole("button", { name: "監査B", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "再送", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "計測終了", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "計測の保存に失敗しました" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /✓ 監査B/ })).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "計測終了", exact: true }),
  ).toBeEnabled();
  const { data: sessions } = await createServiceClient()
    .from("measurement_sessions")
    .select("status")
    .eq("race_id", audit.raceId);
  expect(sessions?.map((s) => s.status)).toEqual(["measuring"]);
  await page.unrouteAll();
  await page.getByRole("button", { name: "計測終了", exact: true }).click();
  await expect(page.getByText("計測一覧", { exact: true })).toBeVisible();
  const saved = await records(audit.raceId);
  expect(saved).toHaveLength(2);
  expect(saved.find((r) => r.id === failedTap?.id)?.measured_at_ms).toBe(
    failedTap?.measured_at_ms,
  );
  await page.reload();
  await page.getByRole("tab", { name: "表示", exact: true }).click();
  await expect(page.getByText("監査B", { exact: true })).toBeVisible();
});

test("completion waits for a pending record before showing the result", async ({
  page,
  audit,
}) => {
  await join(page, audit.raceId);
  await page.getByRole("button", { name: "監査A", exact: true }).click();
  await expect.poll(() => records(audit.raceId).then((r) => r.length)).toBe(1);
  let intercepted = false;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/rest/v1/measurement_records**", async (route) => {
    if (route.request().method() === "POST") {
      intercepted = true;
      await gate;
    }
    await route.continue();
  });
  try {
    await page.getByRole("button", { name: "監査B", exact: true }).click();
    await expect.poll(() => intercepted).toBe(true);
    await page.getByRole("button", { name: "計測終了", exact: true }).click();
    await expect(
      page.getByText("計測を保存中…", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "計測終了", exact: true }),
    ).toBeDisabled();
    release();
    await expect(page.getByText("計測一覧", { exact: true })).toBeVisible();
    await expect
      .poll(() => records(audit.raceId).then((r) => r.length))
      .toBe(2);
    await page.reload();
    await page.getByRole("tab", { name: "表示", exact: true }).click();
    await expect(page.getByText("監査B", { exact: true })).toBeVisible();
  } finally {
    release();
  }
});

test("undo waits for the first session creation and removes its tap", async ({
  page,
  audit,
}) => {
  await join(page, audit.raceId);
  let intercepted = false;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/rest/v1/measurement_sessions**", async (route) => {
    if (route.request().method() === "POST") {
      intercepted = true;
      await gate;
    }
    await route.continue();
  });
  try {
    await page.getByRole("button", { name: "監査A", exact: true }).click();
    await expect.poll(() => intercepted).toBe(true);
    await page
      .getByRole("button", { name: "直前の入力を取り消す", exact: true })
      .click();
    await expect(
      page.getByText("取り消しを保存中…", { exact: true }),
    ).toBeVisible();
    release();
    await expect(
      page.getByRole("button", { name: "監査A", exact: true }),
    ).toBeEnabled();
    expect(await records(audit.raceId)).toHaveLength(0);
  } finally {
    release();
  }
});

test("retry is idempotent after a committed record loses its response", async ({
  page,
  audit,
}) => {
  await join(page, audit.raceId);
  let committed = false;
  await page.route("**/rest/v1/measurement_records**", async (route) => {
    if (route.request().method() === "POST" && !committed) {
      const response = await route.fetch();
      expect(response.ok()).toBe(true);
      committed = true;
      await route.abort("failed");
    } else await route.continue();
  });
  await page.getByRole("button", { name: "監査A", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "再送", exact: true }),
  ).toBeVisible();
  const before = await records(audit.raceId);
  expect(before).toHaveLength(1);
  await page.getByRole("button", { name: "再送", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "再送", exact: true }),
  ).toHaveCount(0);
  const after = await records(audit.raceId);
  expect(after).toHaveLength(1);
  expect(after[0].id).toBe(before[0].id);
  expect(after[0].measured_at_ms).toBe(before[0].measured_at_ms);
  await page.getByRole("button", { name: "計測終了", exact: true }).click();
  await expect(page.getByText("計測一覧", { exact: true })).toBeVisible();
});

test("other teams can be tapped during undo without premature auto-completion", async ({
  page,
  audit,
}) => {
  await join(page, audit.raceId);
  await page.getByRole("button", { name: "監査A", exact: true }).click();
  await expect.poll(() => records(audit.raceId).then((r) => r.length)).toBe(1);
  let intercepted = false;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/rest/v1/measurement_records**", async (route) => {
    if (
      route.request().method() === "POST" &&
      route.request().postDataJSON().team_id === audit.teamIds[1]
    ) {
      intercepted = true;
      await gate;
    }
    await route.continue();
  });
  try {
    await page.getByRole("button", { name: "監査B", exact: true }).click();
    await expect.poll(() => intercepted).toBe(true);
    await page
      .getByRole("button", { name: "直前の入力を取り消す", exact: true })
      .click();
    await expect(
      page.getByText("取り消しを保存中…", { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "監査C", exact: true }).click();
    await expect(page.getByRole("button", { name: /✓ 監査C/ })).toBeVisible();
    release();
    await expect(
      page.getByRole("button", { name: "監査B", exact: true }),
    ).toBeEnabled();
    await expect(
      page.getByRole("button", { name: "計測終了", exact: true }),
    ).toBeEnabled();
    const { data: sessions } = await createServiceClient()
      .from("measurement_sessions")
      .select("status")
      .eq("race_id", audit.raceId);
    expect(sessions?.map((s) => s.status)).toEqual(["measuring"]);
    const saved = await records(audit.raceId);
    expect(saved.map((r) => r.team_id).sort()).toEqual(
      [audit.teamIds[0], audit.teamIds[2]].sort(),
    );
  } finally {
    release();
  }
});

test("failed undo keeps its tap visible and can be retried", async ({
  page,
  audit,
}) => {
  await join(page, audit.raceId);
  await page.getByRole("button", { name: "監査A", exact: true }).click();
  await expect.poll(() => records(audit.raceId).then((r) => r.length)).toBe(1);
  await page.route("**/rest/v1/measurement_records**", (route) =>
    route.request().method() === "DELETE"
      ? route.abort("failed")
      : route.continue(),
  );
  await page
    .getByRole("button", { name: "直前の入力を取り消す", exact: true })
    .click();
  await expect(
    page.getByRole("alert").filter({ hasText: "取り消しの保存に失敗しました" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /✓ 監査A/ })).toBeDisabled();
  expect(await records(audit.raceId)).toHaveLength(1);
  await page.unrouteAll();
  await page
    .getByRole("button", { name: "直前の入力を取り消す", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "監査A", exact: true }),
  ).toBeEnabled();
  expect(await records(audit.raceId)).toHaveLength(0);
});

test("failed all-teams auto-completion keeps records available to retry", async ({
  page,
  audit,
}) => {
  await join(page, audit.raceId);
  await page.getByRole("button", { name: "監査A", exact: true }).click();
  await expect.poll(() => records(audit.raceId).then((r) => r.length)).toBe(1);
  await page.route("**/rest/v1/measurement_records**", (route) =>
    route.request().method() === "POST"
      ? route.abort("failed")
      : route.continue(),
  );
  await page.getByRole("button", { name: "監査B", exact: true }).click();
  await page.getByRole("button", { name: "監査C", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "計測の保存に失敗しました" }),
  ).toBeVisible();
  await page.unrouteAll();
  await page.getByRole("button", { name: "計測終了", exact: true }).click();
  await expect(page.getByText("計測一覧", { exact: true })).toBeVisible();
  expect(await records(audit.raceId)).toHaveLength(3);
});
