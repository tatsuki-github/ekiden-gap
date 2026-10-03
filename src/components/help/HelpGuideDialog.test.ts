import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("HelpGuideDialog content", () => {
  const source = readFileSync(
    resolve(__dirname, "../../components/help/HelpGuideDialog.tsx"),
    "utf8"
  );

  it("documents participant-facing behavior without admin-only steps", () => {
    expect(source).toContain("男子（青）／女子（ピンク）");
    expect(source).toContain("期間外・練習可");
    expect(source).toContain("練習計測モード");
    expect(source).toContain("再読み込みすると消えます");
    expect(source).toContain(
      "全チームをタップするか、計測開始から10分経つと自動で終了します"
    );
    expect(source).toContain("/help/11-practice.png");
    expect(source).toContain("10. 計測を削除する／名前を変える");

    expect(source).not.toContain("管理者");
    expect(source).not.toContain("新しい大会を作る");
    expect(source).not.toContain("大会を編集する");
    expect(source).not.toContain("/help/07-create-race.png");
    expect(source).not.toContain("/help/10-edit-race.png");
    expect(source).not.toContain("利用停止");
  });
});
