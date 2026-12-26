import { describe, expect, it } from "vitest";
import { push, step, stillWater } from "./water";

const run = (w: ReturnType<typeof stillWater>, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) if (!step(w, 1 / 60)) return t;
  return null;
};

describe("器の水", () => {
  it("目標の高さで止まり、計算も終わる", () => {
    const w = stillWater(0);
    w.target = 120;
    expect(run(w, 8)).not.toBeNull();
    expect(w.level).toBe(120);
  });
  it("押すとゆれて、数秒でおさまる", () => {
    const w = stillWater(50);
    push(w, 90);
    step(w, 0.1);
    expect(Math.abs(w.waves[0])).toBeGreaterThan(1);
    expect(run(w, 8)).not.toBeNull();
    expect(w.waves).toEqual([0, 0, 0, 0]);
  });
  it("強く押しても、うねりの高さは決めた幅をこえない", () => {
    const w = stillWater(50);
    push(w, 5000);
    for (let i = 0; i < 120; i++) {
      step(w, 1 / 60);
      expect(Math.abs(w.waves[0])).toBeLessThanOrEqual(15);
    }
  });
});
