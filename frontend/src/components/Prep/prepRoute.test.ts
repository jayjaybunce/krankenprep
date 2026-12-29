import { describe, expect, it } from "vitest";
import { parsePrepSplat, prepPath } from "./prepRoute";

describe("parsePrepSplat", () => {
  it("handles an empty splat", () => {
    expect(parsePrepSplat("")).toEqual({ bossId: undefined });
  });

  it("reads boss and section", () => {
    expect(parsePrepSplat("12/section/34")).toEqual({
      bossId: "12",
      sectionId: 34,
    });
  });

  it("reads a note link", () => {
    expect(parsePrepSplat("12/section/34/note/56")).toEqual({
      bossId: "12",
      sectionId: 34,
      noteId: 56,
    });
  });

  it("reads raidplan links in the existing format", () => {
    expect(parsePrepSplat("12/section/34/raidplan/abc-def/tab/t1")).toEqual({
      bossId: "12",
      sectionId: 34,
      raidplanId: "abc-def",
      tabId: "t1",
    });
  });

  it("ignores malformed ids and trailing keys", () => {
    expect(parsePrepSplat("12/section/nope/note")).toEqual({
      bossId: "12",
      sectionId: undefined,
    });
  });
});

describe("prepPath", () => {
  it("round-trips through parsePrepSplat", () => {
    const route = {
      bossId: "12",
      sectionId: 34,
      noteId: 56,
      raidplanId: "abc",
      tabId: "t1",
    };
    const path = prepPath(route);
    expect(path).toBe("/prep/12/section/34/note/56/raidplan/abc/tab/t1");
    expect(parsePrepSplat(path.replace("/prep/", ""))).toEqual(route);
  });

  it("drops a tab without a raidplan", () => {
    expect(prepPath({ bossId: "1", sectionId: 2, tabId: "x" })).toBe(
      "/prep/1/section/2",
    );
  });

  it("falls back to /prep without a boss", () => {
    expect(prepPath({})).toBe("/prep");
  });
});
