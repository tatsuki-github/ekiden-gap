import { describe, expect, it } from "vitest";
import { categoryBadgeClassName, categoryLabel } from "./category";

describe("category", () => {
  it("labels male and female in Japanese", () => {
    expect(categoryLabel("male")).toBe("男子");
    expect(categoryLabel("female")).toBe("女子");
  });

  it("uses distinct color classes for male and female", () => {
    const male = categoryBadgeClassName("male");
    const female = categoryBadgeClassName("female");
    expect(male).toContain("sky");
    expect(female).toContain("rose");
    expect(male).not.toEqual(female);
  });
});
