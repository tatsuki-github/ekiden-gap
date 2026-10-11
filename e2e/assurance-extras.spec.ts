import {
  test,
  expect,
  ready,
  tap,
  createServiceClient,
  createRaceViaApi,
} from "./assurance.helpers";

test("home search finds its own race and recovers from an empty search", async ({
  page,
  audit,
}) => {
  // Search is exposed only at >=5 races. Own two additional temporary fixtures.
  for (let n = 0; n < 2; n++)
    audit.races.add(
      (
        await createRaceViaApi({
          name: `[e2e-assurance] search padding ${Date.now()} ${n}`,
        })
      ).raceId,
    );
  const race = await createServiceClient()
    .from("races")
    .select("name")
    .eq("id", audit.raceId)
    .single();
  expect(race.error).toBeNull();
  await page.goto("/");
  const search = page.getByRole("searchbox", { name: "大会を検索して参加" });
  await search.fill(race.data!.name);
  await expect(page.locator(`a[href="/races/${audit.raceId}"]`)).toBeVisible();
  await expect(page.locator("li")).toHaveCount(1);
  await search.fill(`absent-${audit.raceId}`);
  await expect(
    page.getByText("該当する大会がありません", { exact: true }),
  ).toBeVisible();
  await search.fill("");
  await expect(page.locator(`a[href="/races/${audit.raceId}"]`)).toBeVisible();
});

test("location addition validates empty input retains draft on failure and persists retry", async ({
  page,
  audit,
}) => {
  await ready(page, audit.raceId);
  await tap(page, "地点を追加");
  await tap(page, "追加して選択");
  await expect(
    page.getByText("地点名を入力してください", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("新しい地点", { exact: true }).fill("信頼性追加地点🙂");
  await page.route("**/rest/v1/race_presets**", (r) =>
    r.request().method() === "POST" ? r.abort("failed") : r.continue(),
  );
  await tap(page, "追加して選択");
  await expect(
    page.getByText("地点の追加に失敗しました", { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("新しい地点", { exact: true })).toHaveValue(
    "信頼性追加地点🙂",
  );
  await page.unrouteAll();
  await tap(page, "追加して選択");
  await expect(
    page.getByRole("button", { name: "信頼性追加地点🙂", exact: true }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole("tab", { name: "計測", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "信頼性追加地点🙂", exact: true }),
  ).toBeVisible();
  const rows = await createServiceClient()
    .from("race_presets")
    .select("label")
    .eq("race_id", audit.raceId)
    .eq("label", "信頼性追加地点🙂");
  expect(rows.data).toHaveLength(1);
});

test("display name is shared across races and markup is shown as text", async ({
  page,
  audit,
}) => {
  await ready(page, audit.raceId);
  const second = await createRaceViaApi({
    name: `[e2e-assurance] name propagation ${Date.now()}`,
  });
  audit.races.add(second.raceId);
  await page.goto(`/races/${second.raceId}`);
  await expect(
    page.getByRole("tab", { name: "計測", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "編集", exact: true }).last().click();
  const name = "<b>監査＆🙂</b>";
  await page.getByLabel("計測者名", { exact: true }).fill(name);
  await tap(page, "保存");
  await expect(
    page.getByText(`計測者: ${name}`, { exact: true }),
  ).toBeVisible();
  expect(await page.locator("b").filter({ hasText: "監査＆🙂" }).count()).toBe(
    0,
  );
  await page.goto(`/races/${audit.raceId}`);
  await expect(
    page.getByText(`計測者: ${name}`, { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByText(`計測者: ${name}`, { exact: true }),
  ).toBeVisible();
});

test("home list failure must not simultaneously claim that no races exist", async ({
  page,
}) => {
  await page.route("**/rest/v1/races**", (r) =>
    r.request().method() === "GET"
      ? r.fulfill({
          status: 400,
          contentType: "application/json",
          headers: { "access-control-allow-origin": "*" },
          body: JSON.stringify({
            message: "test list failure",
            code: "TEST_ERROR",
          }),
        })
      : r.continue(),
  );
  await page.goto("/");
  await expect(
    page.getByText("大会一覧の取得に失敗しました", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("まだ大会がありません。", { exact: true }),
  ).toHaveCount(0);
});
