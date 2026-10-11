import {
  test,
  expect,
  ready,
  tap,
  state,
  labels,
  recordCount,
  createServiceClient,
} from "./assurance.helpers";
import type { Page } from "@playwright/test";

async function finish(page: Page) {
  await tap(page, "計測終了");
  await expect(page.getByText("計測一覧", { exact: true })).toBeVisible();
}

async function failNextRecord(page: Page) {
  let failed: { id: string; measured_at_ms: number } | undefined;
  await page.route("**/rest/v1/measurement_records**", (route) => {
    if (route.request().method() === "POST") {
      failed = route.request().postDataJSON();
      return route.abort("failed");
    }
    return route.continue();
  });
  await tap(page, labels[1]);
  await expect(
    page.getByRole("button", { name: "再送", exact: true }),
  ).toBeVisible();
  return failed!;
}

test("an old measuring snapshot cannot overwrite a confirmed completion", async ({
  page,
  audit,
}) => {
  // Isolate a stale HTTP snapshot from later websocket refreshes.
  await page.routeWebSocket("**/realtime/v1/websocket**", (socket) =>
    socket.close(),
  );
  await ready(page, audit.raceId);
  await tap(page, labels[0]);
  await recordCount(audit.raceId, 1);
  let held = false;
  let intercepted = false;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/rest/v1/measurement_sessions**", async (route) => {
    if (route.request().method() === "GET" && !intercepted) {
      intercepted = true;
      const old = await route.fetch();
      expect(
        (await old.json()).some(
          (s: { status: string }) => s.status === "measuring",
        ),
      ).toBe(true);
      held = true;
      await gate;
      await route.fulfill({ response: old });
    } else await route.continue();
  });
  try {
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect.poll(() => held).toBe(true);
    await finish(page);
    release();
    await page.waitForLoadState("networkidle");
    await expect(page.getByText("計測中", { exact: true })).toHaveCount(0);
    await expect(
      page
        .locator('[id^="session-"]')
        .getByRole("button", { name: "編集", exact: true }),
    ).toBeVisible();
  } finally {
    release();
  }
});

test("deleting a completed session after its response was lost cannot resurrect it", async ({
  page,
  audit,
}) => {
  await ready(page, audit.raceId);
  await tap(page, labels[0]);
  await recordCount(audit.raceId, 1);
  await page.route("**/rest/v1/measurement_sessions**", async (r) => {
    if (
      r.request().method() === "PATCH" &&
      r.request().postDataJSON()?.status === "completed"
    ) {
      expect((await r.fetch()).ok()).toBe(true);
      await r.abort("failed");
    } else await r.continue();
  });
  await tap(page, "計測終了");
  await expect(
    page.getByRole("alert").filter({ hasText: "計測の保存に失敗" }),
  ).toBeVisible();
  expect((await state(audit.raceId)).sessions[0].status).toBe("completed");
  await page.unrouteAll();
  const admin = await audit.actor("土山竜輝");
  await ready(admin, audit.raceId);
  await admin.getByRole("tab", { name: "表示", exact: true }).click();
  await admin
    .locator('[id^="session-"]')
    .getByRole("button", { name: "削除", exact: true })
    .click();
  await admin
    .getByRole("alertdialog")
    .getByRole("button", { name: "削除する", exact: true })
    .click();
  await expect(admin.locator('[id^="session-"]')).toHaveCount(0);
  await page.reload();
  await page.getByRole("tab", { name: "表示", exact: true }).click();
  expect((await state(audit.raceId)).sessions).toHaveLength(0);
  expect(
    await page.evaluate(() =>
      Object.keys(localStorage).filter((k) =>
        k.startsWith("ekiden-measurement-outbox:"),
      ),
    ),
  ).toEqual([]);
});

test("first tap survives reload when even session creation failed", async ({
  page,
  audit,
}) => {
  await ready(page, audit.raceId);
  await page.route("**/rest/v1/measurement_sessions**", (r) =>
    r.request().method() === "POST" ? r.abort("failed") : r.continue(),
  );
  await tap(page, labels[0]);
  await expect(
    page.getByRole("button", { name: "再送", exact: true }),
  ).toBeVisible();
  const journal = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) =>
      k.startsWith("ekiden-measurement-outbox:"),
    );
    return key ? JSON.parse(localStorage.getItem(key)!) : null;
  });
  expect(journal.records).toHaveLength(1);
  expect((await state(audit.raceId)).sessions).toHaveLength(0);
  await page.reload();
  await expect(
    page.getByRole("tab", { name: "計測", exact: true }),
  ).toBeVisible();
  await page.unrouteAll();
  await page
    .getByRole("button", { name: "未送信の計測を再送", exact: true })
    .click();
  await recordCount(audit.raceId, 1);
  const saved = await state(audit.raceId);
  expect(saved.sessions).toHaveLength(1);
  expect(saved.sessions[0].id).toBe(journal.session.id);
  expect(saved.records[0].id).toBe(journal.records[0].id);
  expect(saved.records[0].measured_at_ms).toBe(
    journal.records[0].measured_at_ms,
  );
});

test("model-based tap and undo sequence agrees with database after every action", async ({
  page,
  audit,
}) => {
  await ready(page, audit.raceId);
  const model: number[] = [];
  // Fixed seed: repeatable mixed sequence; keep E untapped to avoid completion.
  let seed = 0xe21de;
  const actions: string[] = [];
  for (let i = 0; i < 18; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const available = [0, 1, 2, 3].filter((n) => !model.includes(n));
    if (model.length && (seed % 3 === 0 || !available.length)) {
      actions.push("undo");
      const removed = model.pop()!;
      await tap(page, "直前の入力を取り消す");
      await expect(
        page.getByRole("button", { name: labels[removed], exact: true }),
      ).toBeEnabled();
    } else {
      const selected = available[seed % available.length];
      actions.push(labels[selected]);
      await tap(page, labels[selected]);
      model.push(selected);
    }
    await recordCount(audit.raceId, model.length);
    const saved = await state(audit.raceId);
    expect(saved.sessions).toHaveLength(1);
    expect(saved.records.map((r) => r.team_id).sort()).toEqual(
      model.map((n) => audit.teamIds[n]).sort(),
    );
    expect(new Set(saved.records.map((r) => r.id)).size).toBe(model.length);
  }
  await test.info().attach("model-actions", {
    body: JSON.stringify(actions),
    contentType: "application/json",
  });
});

test("double taps and simultaneous teams save one unique record per team", async ({
  page,
  audit,
}) => {
  await ready(page, audit.raceId);
  await page.evaluate(
    (names) => {
      const buttons = [
        ...document.querySelectorAll<HTMLButtonElement>("button"),
      ];
      for (const name of names)
        buttons.find((b) => b.textContent?.trim() === name)?.click();
    },
    [...labels, ...labels],
  );
  await expect(page.getByText("計測一覧", { exact: true })).toBeVisible();
  const saved = await state(audit.raceId);
  expect(saved.sessions).toHaveLength(1);
  expect(saved.records).toHaveLength(5);
  expect(new Set(saved.records.map((r) => r.team_id)).size).toBe(5);
  expect(saved.sessions[0].status).toBe("completed");
});

test("completion handles a failed session PATCH without discarding records", async ({
  page,
  audit,
}) => {
  await ready(page, audit.raceId);
  await tap(page, labels[0]);
  await recordCount(audit.raceId, 1);
  const before = await state(audit.raceId);
  await page.route("**/rest/v1/measurement_sessions**", (r) =>
    r.request().method() === "PATCH" ? r.abort("failed") : r.continue(),
  );
  await tap(page, "計測終了");
  await expect(
    page.getByRole("alert").filter({ hasText: "計測の保存に失敗" }),
  ).toBeVisible();
  expect((await state(audit.raceId)).sessions[0].status).toBe("measuring");
  await page.unrouteAll();
  await finish(page);
  const after = await state(audit.raceId);
  expect(after.records).toEqual(before.records);
  expect(after.sessions[0].status).toBe("completed");
});

test("completion PATCH with a lost response is safe to retry", async ({
  page,
  audit,
}) => {
  await ready(page, audit.raceId);
  await tap(page, labels[0]);
  await recordCount(audit.raceId, 1);
  let lost = false;
  await page.route("**/rest/v1/measurement_sessions**", async (r) => {
    if (
      r.request().method() === "PATCH" &&
      r.request().postDataJSON()?.status === "completed" &&
      !lost
    ) {
      const response = await r.fetch();
      expect(response.ok()).toBe(true);
      lost = true;
      await r.abort("failed");
    } else await r.continue();
  });
  await tap(page, "計測終了");
  await expect(
    page.getByRole("alert").filter({ hasText: "計測の保存に失敗" }),
  ).toBeVisible();
  expect((await state(audit.raceId)).sessions[0].status).toBe("completed");
  await page.unrouteAll();
  await finish(page);
  expect((await state(audit.raceId)).sessions).toHaveLength(1);
  await recordCount(audit.raceId, 1);
});

test("separate participants keep independent sessions and receive each other live", async ({
  page,
  audit,
}) => {
  await ready(page, audit.raceId);
  const other = await audit.actor();
  await ready(other, audit.raceId);
  await Promise.all([tap(page, labels[0]), tap(other, labels[2])]);
  await recordCount(audit.raceId, 2);
  const saved = await state(audit.raceId);
  expect(saved.sessions).toHaveLength(2);
  expect(new Set(saved.sessions.map((s) => s.observer_id)).size).toBe(2);
  await Promise.all([finish(page), finish(other)]);
  for (const actor of [page, other]) {
    await expect(actor.locator('[id^="session-"]')).toHaveCount(2);
    await expect(actor.getByText(labels[0], { exact: true })).toBeVisible();
    await expect(actor.getByText(labels[2], { exact: true })).toBeVisible();
  }
});

test("an ordinary viewer cannot edit or delete another participant result", async ({
  page,
  audit,
}) => {
  await ready(page, audit.raceId);
  await tap(page, labels[0]);
  await finish(page);
  const viewer = await audit.actor();
  await ready(viewer, audit.raceId);
  await viewer.getByRole("tab", { name: "表示", exact: true }).click();
  const card = viewer.locator('[id^="session-"]');
  await expect(card).toHaveCount(1);
  await expect(card.getByRole("button", { name: /編集|削除/ })).toHaveCount(0);
});

test("first tap recovery and repeated retries retain the tap timestamp", async ({
  page,
  audit,
}) => {
  await ready(page, audit.raceId);
  await page.context().setOffline(true);
  await tap(page, labels[0]);
  await expect(
    page.getByRole("button", { name: "再送", exact: true }),
  ).toBeVisible();
  await page.context().setOffline(false);
  let sent: { measured_at_ms: number } | undefined;
  await page.route("**/rest/v1/measurement_records**", async (r) => {
    if (r.request().method() === "POST") sent = r.request().postDataJSON();
    await r.continue();
  });
  await tap(page, "再送");
  await recordCount(audit.raceId, 1);
  await finish(page);
  expect((await state(audit.raceId)).records[0].measured_at_ms).toBe(
    sent!.measured_at_ms,
  );
});

test("practice mode remains local after taps completion and reload", async ({
  page,
  audit,
}) => {
  const result = await createServiceClient()
    .from("races")
    .update({
      participation_starts_at: new Date(Date.now() + 3600000).toISOString(),
    })
    .eq("id", audit.raceId);
  expect(result.error).toBeNull();
  await ready(page, audit.raceId, true);
  await tap(page, labels[0]);
  await tap(page, labels[1]);
  await finish(page);
  await expect(
    page.getByText("練習・再読み込みで消えます", { exact: true }),
  ).toBeVisible();
  expect((await state(audit.raceId)).records).toHaveLength(0);
  await page.reload();
  await page.getByRole("tab", { name: "表示", exact: true }).click();
  await expect(
    page.getByText("まだ計測がありません", { exact: true }),
  ).toBeVisible();
});

test("portrait landscape dark theme and help do not create horizontal overflow", async ({
  page,
  audit,
}) => {
  await ready(page, audit.raceId);
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  for (const viewport of [
    { width: 320, height: 640 },
    { width: 844, height: 390 },
    { width: 1280, height: 720 },
  ]) {
    await page.setViewportSize(viewport);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await tap(page, "使い方を見る");
    const dialog = page.getByRole("dialog", { name: "使い方" });
    await expect(dialog).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await dialog.getByRole("button", { name: "閉じる" }).last().click();
  }
});

test("unsynced record survives browser Back and revisiting the race", async ({
  page,
  audit,
}) => {
  await page.goto("/");
  await page.locator(`a[href="/races/${audit.raceId}"]`).click();
  await page.getByRole("tab", { name: "計測", exact: true }).click();
  await tap(page, "A地点");
  await tap(page, labels[0]);
  await recordCount(audit.raceId, 1);
  const failed = await failNextRecord(page);
  await page.goBack();
  await expect(page).toHaveURL(/\.dev\/$|localhost:\d+\/$/);
  await page.unrouteAll();
  await page.goto(`/races/${audit.raceId}`);
  await page.getByRole("tab", { name: "表示", exact: true }).click();
  await expect
    .poll(
      () =>
        state(audit.raceId).then((s) =>
          s.records.some((r) => r.id === failed.id),
        ),
      { timeout: 15000 },
    )
    .toBe(true);
});

test("unsynced record survives full reload while the record endpoint fails", async ({
  page,
  audit,
}) => {
  await ready(page, audit.raceId);
  await tap(page, labels[0]);
  await recordCount(audit.raceId, 1);
  const failed = await failNextRecord(page);
  await page.reload();
  await expect(
    page.getByRole("tab", { name: "計測", exact: true }),
  ).toBeVisible();
  await page.unrouteAll();
  await page.getByRole("tab", { name: "表示", exact: true }).click();
  await expect
    .poll(
      () =>
        state(audit.raceId).then((s) =>
          s.records.some((r) => r.id === failed.id),
        ),
      { timeout: 15000 },
    )
    .toBe(true);
});

test("unsynced live tap survives participation period ending", async ({
  page,
  audit,
}) => {
  const result = await createServiceClient()
    .from("races")
    .update({
      participation_ends_at: new Date(Date.now() - 60000 + 12000).toISOString(),
    })
    .eq("id", audit.raceId);
  expect(result.error).toBeNull();
  await ready(page, audit.raceId);
  await tap(page, labels[0]);
  await recordCount(audit.raceId, 1);
  const failed = await failNextRecord(page);
  await expect(
    page.getByRole("tab", { name: "計測（練習）", exact: true }),
  ).toBeVisible({ timeout: 15000 });
  await page.unrouteAll();
  await page.getByRole("tab", { name: "表示", exact: true }).click();
  await expect
    .poll(
      () =>
        state(audit.raceId).then((s) =>
          s.records.some((r) => r.id === failed.id),
        ),
      { timeout: 15000 },
    )
    .toBe(true);
});

test("help dialog contains keyboard focus until closed", async ({
  page,
  audit,
}) => {
  await ready(page, audit.raceId);
  await tap(page, "使い方を見る");
  await expect(page.getByRole("dialog", { name: "使い方" })).toBeVisible();
  await page.keyboard.press("Shift+Tab");
  expect(
    await page.evaluate(() =>
      Boolean(document.activeElement?.closest('[role="dialog"]')),
    ),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("admin block prevents further measurement on the participant already open", async ({
  page,
  audit,
}) => {
  await ready(page, audit.raceId);
  await tap(page, labels[0]);
  await finish(page);
  const admin = await audit.actor("土山竜輝");
  await ready(admin, audit.raceId);
  await admin.getByRole("tab", { name: "表示", exact: true }).click();
  await admin
    .locator('[id^="session-"]')
    .getByRole("button", { name: "利用停止", exact: true })
    .click();
  await admin
    .getByRole("alertdialog")
    .getByRole("button", { name: "利用停止にする", exact: true })
    .click();
  await expect
    .poll(
      async () =>
        (
          await createServiceClient()
            .from("blocked_devices")
            .select("device_id")
            .eq("device_id", audit.deviceId)
        ).data?.length,
    )
    .toBe(1);
  await page.getByRole("tab", { name: "計測", exact: true }).click();
  const location = page.getByRole("button", { name: "A地点", exact: true });
  if (await location.isVisible()) await location.click();
  const team = page.getByRole("button", { name: labels[1], exact: true });
  if (await team.isVisible()) await team.click();
  // Observe the write settling; blocking should keep the original single record.
  await page.waitForTimeout(1000);
  expect((await state(audit.raceId)).records).toHaveLength(1);
});

test("blocked participant is stopped on reload and can resume after unblocking", async ({
  page,
  audit,
}) => {
  await ready(page, audit.raceId);
  const db = createServiceClient();
  const binding = await db
    .from("device_observers")
    .select("observer_id")
    .eq("device_id", audit.deviceId)
    .eq("race_id", audit.raceId)
    .single();
  expect(binding.error).toBeNull();
  expect(
    (
      await db
        .from("blocked_devices")
        .insert({ device_id: audit.deviceId, blocked_by: "土山竜輝" })
    ).error,
  ).toBeNull();
  expect(
    (
      await db.from("blocked_observers").insert({
        observer_id: binding.data!.observer_id,
        blocked_by: "土山竜輝",
      })
    ).error,
  ).toBeNull();
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "利用停止中", exact: true }),
  ).toBeVisible();
  expect(
    (await db.from("blocked_devices").delete().eq("device_id", audit.deviceId))
      .error,
  ).toBeNull();
  expect(
    (
      await db
        .from("blocked_observers")
        .delete()
        .eq("observer_id", binding.data!.observer_id)
    ).error,
  ).toBeNull();
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect(
    page.getByRole("tab", { name: "計測", exact: true }),
  ).toBeVisible();
});

test("observer sees a team rename after returning focus without reloading", async ({
  page,
  audit,
}) => {
  await ready(page, audit.raceId);
  const updated = await createServiceClient()
    .from("teams")
    .update({ name: "信頼性A改名済" })
    .eq("id", audit.teamIds[0]);
  expect(updated.error).toBeNull();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(
    page.getByRole("button", { name: "信頼性A改名済", exact: true }),
  ).toBeVisible();
});

test("closing another tab does not complete an actively measuring tab", async ({
  page,
  audit,
}) => {
  await ready(page, audit.raceId);
  await tap(page, labels[0]);
  await recordCount(audit.raceId, 1);
  const second = await page.context().newPage();
  await ready(second, audit.raceId);
  expect((await state(audit.raceId)).sessions[0].status).toBe("measuring");
  await second.close();
  await tap(page, labels[1]);
  await recordCount(audit.raceId, 2);
});

test("accelerated ten-minute timeout completes once with original timestamp", async ({
  page,
  audit,
}) => {
  await page.clock.install();
  await ready(page, audit.raceId);
  await tap(page, labels[0]);
  await recordCount(audit.raceId, 1);
  const before = await state(audit.raceId);
  await page.clock.fastForward(600001);
  await page.clock.resume();
  await expect(page.getByText("計測一覧", { exact: true })).toBeVisible();
  const after = await state(audit.raceId);
  expect(after.sessions).toHaveLength(1);
  expect(after.sessions[0].status).toBe("completed");
  expect(after.records).toEqual(before.records);
});

test("failed session deletion keeps the complete record and supports retry", async ({
  page,
  audit,
}) => {
  await ready(page, audit.raceId);
  await tap(page, labels[0]);
  await finish(page);
  const before = await state(audit.raceId);
  await page.route("**/rest/v1/measurement_sessions**", (r) =>
    r.request().method() === "DELETE" ? r.abort("failed") : r.continue(),
  );
  await page
    .locator('[id^="session-"]')
    .getByRole("button", { name: "削除", exact: true })
    .click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "削除する", exact: true })
    .click();
  await expect(
    page.getByText("削除に失敗しました", { exact: true }),
  ).toBeVisible();
  expect((await state(audit.raceId)).records).toEqual(before.records);
  await page.unrouteAll();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "削除する", exact: true })
    .click();
  await expect(page.locator('[id^="session-"]')).toHaveCount(0);
  expect((await state(audit.raceId)).records).toHaveLength(0);
});

test("race edit read failure is not reported as nonexistent", async ({
  audit,
}) => {
  const admin = await audit.actor("土山竜輝");
  await admin.route("**/rest/v1/races**", (r) =>
    r.request().method() === "GET" ? r.abort("failed") : r.continue(),
  );
  await admin.goto(`/races/${audit.raceId}/edit`);
  await expect(admin.getByText("読み込み中…", { exact: true })).toHaveCount(0, {
    timeout: 20000,
  });
  await expect(
    admin.getByText("大会が見つかりません", { exact: true }),
  ).toHaveCount(0);
  await expect(admin.locator("main").getByRole("alert")).toBeVisible();
});

test("failed preset load cannot erase existing presets when the form is saved", async ({
  audit,
}) => {
  const admin = await audit.actor("土山竜輝");
  await admin.route("**/rest/v1/race_presets**", (r) =>
    r.request().method() === "GET" ? r.abort("failed") : r.continue(),
  );
  await admin.goto(`/races/${audit.raceId}/edit`);
  await expect(
    admin.getByRole("alert").filter({ hasText: "大会設定の取得に失敗" }),
  ).toBeVisible({ timeout: 20000 });
  await expect(
    admin.getByRole("button", { name: "変更を保存", exact: true }),
  ).toHaveCount(0);
  await admin.unrouteAll();
  await admin.getByRole("button", { name: "再読み込み", exact: true }).click();
  await expect(admin.getByLabel("大会名", { exact: true })).toBeVisible();
  await admin.getByRole("button", { name: "変更を保存", exact: true }).click();
  await expect(admin).toHaveURL(new RegExp(`/races/${audit.raceId}$`));
  const rows = await createServiceClient()
    .from("race_presets")
    .select("label")
    .eq("race_id", audit.raceId);
  expect(rows.error).toBeNull();
  expect(rows.data?.map((r) => r.label).sort()).toEqual(
    ["A地点", "ゴール", "向かい風強め"].sort(),
  );
});

test("retry after a preset save failure does not duplicate a newly added team", async ({
  audit,
}) => {
  const admin = await audit.actor("土山竜輝");
  await admin.goto(`/races/${audit.raceId}/edit`);
  await expect(admin.getByLabel("大会名", { exact: true })).toBeVisible();
  await admin
    .getByRole("button", { name: "＋ チーム追加", exact: true })
    .click();
  await admin
    .getByPlaceholder("チーム 6", { exact: true })
    .fill("信頼性追加チーム");
  await admin.route("**/rest/v1/race_presets**", (r) =>
    r.request().method() === "POST" ? r.abort("failed") : r.continue(),
  );
  await admin.getByRole("button", { name: "変更を保存", exact: true }).click();
  await expect(
    admin.getByRole("alert").filter({ hasText: "地点の更新に失敗" }),
  ).toBeVisible();
  await admin.unrouteAll();
  await admin.getByRole("button", { name: "変更を保存", exact: true }).click();
  await expect(admin).toHaveURL(new RegExp(`/races/${audit.raceId}$`));
  const rows = await createServiceClient()
    .from("teams")
    .select("id,name")
    .eq("race_id", audit.raceId)
    .eq("name", "信頼性追加チーム");
  expect(rows.error).toBeNull();
  expect(rows.data).toHaveLength(1);
});

test("accelerated expired timeout does not repeatedly retry a failing record", async ({
  page,
  audit,
}) => {
  await page.clock.install();
  await ready(page, audit.raceId);
  await tap(page, labels[0]);
  await recordCount(audit.raceId, 1);
  let posts = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/rest/v1/measurement_records**", async (r) => {
    if (r.request().method() === "POST") {
      posts++;
      if (posts >= 8) await gate; // Cap requests: do not hammer the live service.
      await r.abort("failed");
    } else await r.continue();
  });
  try {
    await tap(page, labels[1]);
    await expect(
      page.getByRole("button", { name: "再送", exact: true }),
    ).toBeVisible();
    await page.clock.fastForward(600001);
    await page.clock.resume();
    await page.waitForTimeout(1000);
    await test.info().attach("retry-requests", {
      body: JSON.stringify({ posts }),
      contentType: "application/json",
    });
    expect(posts).toBeLessThanOrEqual(4);
  } finally {
    release();
    await page.unrouteAll({ behavior: "ignoreErrors" });
  }
});
