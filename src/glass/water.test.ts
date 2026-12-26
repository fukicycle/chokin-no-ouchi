import { describe, expect, it } from "vitest";
import { FRAME, settle, stillWater } from "./water";

describe("器の水", () => {
  it("目標の高さで、静かに終わる", () => {
    const frames = settle(stillWater(0), 120);
    expect(frames.at(-1)).toEqual(stillWater(120));
    expect(frames.length * FRAME).toBeLessThan(6);
  });
  it("押すとゆれて、数秒で水平に戻る", () => {
    const frames = settle({ ...stillWater(50), swing: 60 }, 50);
    expect(Math.max(...frames.map((w) => w.tilt))).toBeGreaterThan(4);
    expect(Math.min(...frames.map((w) => w.tilt))).toBeLessThan(-1);
    expect(frames.length * FRAME).toBeLessThan(6);
  });
  it("強く押しても、傾きは決めた幅をこえない", () => {
    const frames = settle({ ...stillWater(50), swing: 5000 }, 50);
    expect(Math.max(...frames.map((w) => Math.abs(w.tilt)))).toBeLessThanOrEqual(14);
  });
});
