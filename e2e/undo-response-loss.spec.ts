import {
  test,
  expect,
  ready,
  tap,
  labels,
  recordCount,
  state,
} from "./assurance.helpers";

for (const committed of [false, true]) {
  for (const nextAction of ["complete", "undo", "reload"] as const) {
    test(`undo response loss (committed=${committed}) followed by ${nextAction}`, async ({
      page,
      audit,
    }) => {
      await ready(page, audit.raceId);
      await tap(page, labels[0]);
      await tap(page, labels[1]);
      await recordCount(audit.raceId, 2);
      const original = (await state(audit.raceId)).records.find(
        (record) => record.team_id === audit.teamIds[1],
      )!;
      expect(original).toBeTruthy();
      let intercepted = false;
      await page.route("**/rest/v1/measurement_records**", async (route) => {
        if (route.request().method() === "DELETE" && !intercepted) {
          intercepted = true;
          if (committed) {
            const response = await route.fetch();
            expect(response.ok()).toBe(true);
          }
          return route.abort("failed");
        }
        return route.continue();
      });
      await tap(page, "直前の入力を取り消す");
      await expect(
        page.getByRole("alert").filter({ hasText: "取り消しの保存に失敗しました" }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: new RegExp(`✓ ${labels[1]}`) }),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: "再送", exact: true })).toBeVisible();
      await recordCount(audit.raceId, committed ? 1 : 2);
      await page.unrouteAll();

      if (nextAction === "undo") {
        await tap(page, "直前の入力を取り消す");
        await expect(page.getByRole("button", { name: labels[1], exact: true })).toBeEnabled();
      }
      if (nextAction === "reload") {
        await page.reload();
      } else {
        await tap(page, "計測終了");
      }
      await expect
        .poll(() => state(audit.raceId).then((s) => ({
          count: s.records.length,
          statuses: s.sessions.map((session) => session.status),
        })), { timeout: 15000 })
        .toEqual({ count: nextAction === "undo" ? 1 : 2, statuses: ["completed"] });
      const after = (await state(audit.raceId)).records;
      if (nextAction === "undo") {
        expect(after.some((record) => record.id === original.id)).toBe(false);
      } else {
        expect(after.find((record) => record.id === original.id)?.measured_at_ms)
          .toBe(original.measured_at_ms);
      }
      await page.reload();
      await page.getByRole("tab", { name: "表示", exact: true }).click();
      await expect(page.getByText("計測一覧", { exact: true })).toBeVisible();
      await expect(page.getByText(labels[0], { exact: true })).toBeVisible();
      if (nextAction !== "undo")
        await expect(page.getByText(labels[1], { exact: true })).toBeVisible();
      else
        await expect(page.getByText(labels[1], { exact: true })).toHaveCount(0);
      await recordCount(audit.raceId, nextAction === "undo" ? 1 : 2);
    });
  }
}
