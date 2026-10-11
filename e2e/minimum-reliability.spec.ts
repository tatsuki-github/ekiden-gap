import {
  test,
  expect,
  ready,
  tap,
  labels,
  state,
  recordCount,
  createServiceClient,
} from "./assurance.helpers";

test("temporary unsent records stay on screen when unload is canceled", async ({
  page,
  audit,
}) => {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith("ekiden-measurement-outbox:"))
        throw new DOMException("Simulated quota", "QuotaExceededError");
      return original.call(this, key, value);
    };
  });
  await ready(page, audit.raceId);
  await tap(page, labels[0]);
  await recordCount(audit.raceId, 1);
  await page.route("**/rest/v1/measurement_records**", (route) =>
    route.request().method() === "POST"
      ? route.abort("failed")
      : route.continue(),
  );
  await tap(page, labels[1]);
  await expect(
    page.getByRole("button", { name: "再送", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    }),
  ).toBe(true);
  await expect(
    page.getByRole("button", { name: new RegExp(`✓ ${labels[1]}`) }),
  ).toBeVisible();
  await page.unrouteAll();
  await tap(page, "計測終了");
  await expect(page.getByText("計測一覧", { exact: true })).toBeVisible();
  await recordCount(audit.raceId, 2);
});

test("unsent live record remains recoverable when storage fails at period end", async ({
  page,
  audit,
}) => {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith("ekiden-measurement-outbox:"))
        throw new DOMException("Simulated quota", "QuotaExceededError");
      return original.call(this, key, value);
    };
  });
  const updated = await createServiceClient()
    .from("races")
    .update({
      participation_ends_at: new Date(Date.now() - 60000 + 12000).toISOString(),
    })
    .eq("id", audit.raceId);
  expect(updated.error).toBeNull();
  await ready(page, audit.raceId);
  await tap(page, labels[0]);
  await recordCount(audit.raceId, 1);
  let originalId = "";
  await page.route("**/rest/v1/measurement_records**", (route) => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      if (!Array.isArray(body) && body.team_id === audit.teamIds[1])
        originalId = body.id;
      return route.abort("failed");
    }
    return route.continue();
  });
  await tap(page, labels[1]);
  await expect(
    page.getByRole("button", { name: "再送", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("tab", { name: "計測（練習）", exact: true }),
  ).toBeVisible({ timeout: 15000 });
  await page.unrouteAll();
  await expect
    .poll(
      () =>
        state(audit.raceId).then((s) =>
          s.records.some((r) => r.id === originalId),
        ),
      { timeout: 15000 },
    )
    .toBe(true);
});
