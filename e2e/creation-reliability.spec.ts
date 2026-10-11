import { randomUUID } from "node:crypto";
import {
  test, expect, ready, tap, createServiceClient, recordCount,
} from "./assurance.helpers";

const createFaults = [
  "lost-race-response",
  "lost-race-response-and-rollback-failure",
  "team-failure-and-rollback-failure",
  "lost-team-response-and-rollback-failure",
  "edit-after-lost-team-response",
  "cancel-after-rollback-failure",
] as const;

for (const fault of createFaults) {
  test(`race creation is recoverable after ${fault}`, async ({ audit }) => {
    const page = await audit.actor("土山竜輝");
    const name = `[e2e-assurance] create retry ${randomUUID()}`;
    const db = createServiceClient();
    const edited = fault === "edit-after-lost-team-response";
    const cancel = fault === "cancel-after-rollback-failure";
    const loseRace = fault.startsWith("lost-race-response");
    const loseTeams = fault.startsWith("lost-team-response") || edited;
    const blockRollback = fault !== "lost-race-response";
    let raceId = "";
    let teamIds: string[] = [];
    try {
      await page.goto("/");
      await page.getByRole("button", { name: "新規作成", exact: true }).click();
      await page.getByLabel("大会名", { exact: true }).fill(name);
      await page.getByRole("radio", { name: /男子/ }).check();
      await page.getByPlaceholder("チーム 1").fill("監査甲");
      await page.getByPlaceholder("チーム 2").fill("監査乙");
      if (edited) {
        await page.getByRole("button", { name: "＋ チーム追加" }).click();
        await page.getByPlaceholder("チーム 3").fill("監査丙");
      }
      let lost = false;
      await page.route("**/rest/v1/races**", async (route) => {
        if (route.request().method() === "POST") {
          raceId = route.request().postDataJSON().id;
          audit.races.add(raceId);
          if (loseRace && !lost) {
            lost = true;
            const response = await route.fetch();
            expect(response.ok()).toBe(true);
            return route.abort("failed");
          }
        }
        if (route.request().method() === "DELETE" && blockRollback)
          return route.abort("failed");
        return route.continue();
      });
      if (!loseRace) {
        await page.route("**/rest/v1/teams**", async (route) => {
          if (route.request().method() === "POST") {
            teamIds = route.request().postDataJSON().map((row: { id: string }) => row.id);
            if (loseTeams) {
              const response = await route.fetch();
              expect(response.ok()).toBe(true);
            }
            return route.abort("failed");
          }
          return route.continue();
        });
      }
      await page.getByRole("button", { name: "大会を作成", exact: true }).click();
      await expect(page.getByText(
        loseRace ? "大会の作成に失敗しました" : "チームの登録に失敗しました",
        { exact: true },
      )).toBeVisible();
      expect(raceId).toBeTruthy();
      const partial = await db.from("races").select("id").eq("name", name);
      expect(partial.error).toBeNull();
      expect(partial.data).toHaveLength(blockRollback ? 1 : 0);
      if (blockRollback) await expect(page.getByRole("alert").filter({ hasText: "削除できませんでした" })).toBeVisible();
      await expect(page.getByRole("button", { name: "閉じる", exact: true })).toHaveCount(0);
      await expect(page.getByRole("link", { name: "参加する", exact: true })).toHaveCount(0);
      if (cancel) {
        await page.getByRole("button", { name: "キャンセル", exact: true }).click();
        await expect(page.getByText("作成途中の大会の削除に失敗しました。通信を確認して再試行してください。", { exact: true })).toBeVisible();
        await expect(page.getByText("新しい大会を作成", { exact: true })).toBeVisible();
      }
      await page.unrouteAll();
      if (edited) {
        await page.getByPlaceholder("チーム 1").fill("監査甲改");
        await page.getByPlaceholder("チーム 3").fill("");
      }
      await page.getByRole("button", { name: cancel ? "キャンセル" : "大会を作成", exact: true }).click();
      if (cancel) {
        await expect(page.getByText("新しい大会を作成", { exact: true })).toHaveCount(0);
      } else {
        await expect(page).toHaveURL(new RegExp(`/races/${raceId}$`), { timeout: 15000 });
        await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
      }
      const after = await db.from("races").select("id").eq("name", name);
      expect(after.error).toBeNull();
      expect(after.data).toEqual(cancel ? [] : [{ id: raceId }]);
      const teams = await db.from("teams").select("id,name,display_order")
        .eq("race_id", raceId).order("display_order");
      expect(teams.error).toBeNull();
      expect(teams.data?.map((team) => team.name)).toEqual(
        cancel ? [] : [edited ? "監査甲改" : "監査甲", "監査乙"],
      );
      if (loseTeams) expect(teams.data?.map((team) => team.id)).toEqual(teamIds.slice(0, 2));
    } finally {
      const rows = await db.from("races").select("id").eq("name", name);
      if (rows.error) throw rows.error;
      for (const race of rows.data ?? []) audit.races.add(race.id);
    }
  });
}

for (const fault of ["lost-preset-response", "repeated-enter"]) {
  test(`location addition is unique after ${fault}`, async ({ page, audit }) => {
    await ready(page, audit.raceId);
    await tap(page, "地点を追加");
    const input = page.getByLabel("新しい地点", { exact: true });
    const label = `監査地点-${randomUUID()}`;
    await input.fill(label);
    let posted = 0;
    let originalId = "";
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    await page.route("**/rest/v1/race_presets**", async (route) => {
      if (route.request().method() === "POST") {
        posted++;
        originalId ||= route.request().postDataJSON().id;
        if (fault === "repeated-enter") await gate;
        if (fault === "lost-preset-response" && posted === 1) {
          const response = await route.fetch();
          expect(response.ok()).toBe(true);
          return route.abort("failed");
        }
      }
      return route.continue();
    });
    if (fault === "lost-preset-response") {
      await tap(page, "追加して選択");
      await expect(page.getByText("地点の追加に失敗しました", { exact: true })).toBeVisible();
      await page.unrouteAll();
      await tap(page, "追加して選択");
    } else {
      try {
        await input.press("Enter");
        await expect.poll(() => posted).toBe(1);
        await input.press("Enter");
      } finally { release(); }
    }
    await expect(page.getByRole("button", { name: label, exact: true })).toBeVisible();
    if (fault === "repeated-enter") expect(posted).toBe(1);
    await page.unrouteAll();
    await page.reload();
    await page.getByRole("tab", { name: "計測", exact: true }).click();
    const rows = await createServiceClient().from("race_presets").select("id")
      .eq("race_id", audit.raceId).eq("label", label);
    expect(rows.error).toBeNull();
    expect(rows.data).toEqual([{ id: originalId }]);
    await expect(page.getByRole("button", { name: label, exact: true })).toHaveCount(1);
  });
}

for (const fault of ["binding", "observer"]) {
  test(`existing identity and own edits survive ${fault} read failure`, async ({ page, audit }) => {
    const db = createServiceClient();
    await ready(page, audit.raceId);
    await tap(page, "信頼性A");
    await recordCount(audit.raceId, 1);
    await tap(page, "計測終了");
    await expect(page.getByText("計測一覧", { exact: true })).toBeVisible();
    const saved = await db.from("measurement_sessions").select("id")
      .eq("race_id", audit.raceId).single();
    expect(saved.error).toBeNull();
    const before = await db.from("device_observers").select("observer_id")
      .eq("race_id", audit.raceId).eq("device_id", audit.deviceId).single();
    expect(before.error).toBeNull();
    const sessionId = saved.data!.id;
    const observerId = before.data!.observer_id;
    await expect(page.locator(`#session-${sessionId}`).getByRole("button", { name: "編集", exact: true })).toBeVisible();
    await page.route(`**/rest/v1/${fault === "binding" ? "device_observers" : "observers"}**`, (route) => {
      const params = new URL(route.request().url()).searchParams;
      if (route.request().method() === "GET" && params.get("race_id") === `eq.${audit.raceId}` &&
          (fault === "binding" || params.get("id") === `eq.${observerId}`))
        return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ message: "Simulated identity read failure" }) });
      return route.continue();
    });
    await page.reload();
    await expect(page.getByRole("alert").filter({ hasText: "大会の取得に失敗しました" })).toBeVisible();
    const after = await db.from("device_observers").select("observer_id")
      .eq("race_id", audit.raceId).eq("device_id", audit.deviceId).single();
    expect(after.error).toBeNull();
    expect(after.data).toEqual(before.data);
    const observers = await db.from("observers").select("id").eq("race_id", audit.raceId);
    expect(observers.error).toBeNull();
    expect(observers.data).toEqual([{ id: observerId }]);
    await page.unrouteAll();
    await page.getByRole("button", { name: "再読み込み", exact: true }).click();
    await page.getByRole("tab", { name: "表示", exact: true }).click();
    await expect(page.locator(`#session-${sessionId}`).getByRole("button", { name: "編集", exact: true })).toBeVisible();
    await recordCount(audit.raceId, 1);
  });
}
