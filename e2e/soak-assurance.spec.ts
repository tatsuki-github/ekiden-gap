import {
  test,
  expect,
  ready,
  tap,
  state,
  labels,
  recordCount,
} from "./assurance.helpers";

test("real elapsed ten minutes auto-completes and retains the saved record", async ({
  page,
  audit,
}) => {
  test.skip(
    test.info().project.name !== "iphone-real-time-soak",
    "Use soak-assurance.config.ts for the actual ten-minute test.",
  );
  const start = Date.now();
  await ready(page, audit.raceId);
  await tap(page, labels[0]);
  await recordCount(audit.raceId, 1);
  const initial = await state(audit.raceId);
  const first = initial.records[0].measured_at_ms;
  await test
    .info()
    .attach("real-start", {
      body: JSON.stringify({ first, started: start }),
      contentType: "application/json",
    });
  await page.waitForTimeout(65_000);
  const active = await state(audit.raceId);
  expect(active.sessions[0].status).toBe("measuring");
  expect(Date.now() - Date.parse(active.sessions[0].last_seen_at)).toBeLessThan(
    30_000,
  );
  await expect(page.getByText("計測一覧", { exact: true })).toBeVisible({
    timeout: 600_000,
  });
  const completed = await state(audit.raceId);
  expect(completed.sessions[0].status).toBe("completed");
  expect(completed.records).toHaveLength(1);
  expect(completed.records[0].measured_at_ms).toBe(first);
  expect(Date.now() - first).toBeGreaterThanOrEqual(600_000);
  await test
    .info()
    .attach("real-end", {
      body: JSON.stringify({
        elapsedMs: Date.now() - first,
        status: completed.sessions[0].status,
      }),
      contentType: "application/json",
    });
});
