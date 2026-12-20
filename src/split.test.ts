import { it, expect } from "vitest";
import { splitRepair } from "./split";
import type { Targets } from "./navigation";

it("requires agreement, keeps conflicting targets unresolved and accepts a uniquely moved chapter marker", () => {
  const passages = [
    "1",
    "2",
    "3",
    "4",
    "5",
    "Kapitel 1",
    "Kapitel 2",
    "Kapitel 3",
    "Kapitel 4",
    "Kapitel 5",
  ].map((text, i) => ({
    text,
    heading: i > 5,
    paragraph: i < 5 ? i : 0,
    spine: Math.max(0, i - 4),
  }));
  const targets: Targets = new Map([
    ["early", new Map([["", { block: 0, offset: 0 }]])],
    ["first", new Map([["s1", { block: 5, offset: 0 }]])],
    ["other", new Map([["s2", { block: 7, offset: 0 }]])],
  ]);
  const evidence = new Map(
    [0, 1, 2, 3].map((i) => [i, JSON.stringify(["early", "s" + (i + 1)])]),
  );
  const repair = splitRepair(passages, targets, evidence);
  repair.propose("toc.ncx", "early#s1", "Kapitel 1");
  repair.propose("toc.ncx", "early#s2", "Kapitel 2"); // surviving ID contradicts heading
  repair.propose("toc.ncx", "early#s3", "Kapitel 4"); // captions disagree
  repair.propose("toc.ncx", "https://example.invalid/early#s4", "Kapitel 4");
  repair.propose("toc.ncx", "early#s5", "Kapitel 5"); // no matching printed link
  expect(repair.commit()).toBe(1);
  expect([...targets.get("early")!.keys()]).toEqual(["", "s1"]);
  expect(targets.get("early")!.get("s1")).toEqual({ block: 5, offset: 0 });
});
