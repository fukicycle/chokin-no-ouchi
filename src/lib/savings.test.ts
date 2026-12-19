import { describe, expect, it } from "vitest";
import {
  dailyShares,
  limitFor,
  mergeLimits,
  monthOutlook,
  quietDays,
  journey,
  monthResult,
  spendingTrend,
  startMonth,
  todayAllowance,
  totalRemaining,
  totalSpecial,
} from "./savings";

const limits = { "2026-11": { limit: 250000 }, "2027-02": { limit: 240000 } };
const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12).toISOString();

describe("利用限度", () => {
  it("いちばん古い利用限度の月から数え始める", () => {
    expect(startMonth(limits)).toBe("2026-11");
    expect(startMonth({})).toBeNull();
  });
  it("その月以前でいちばん新しい利用限度を使う。数え始めより前は無い", () => {
    expect(limitFor(limits, "2026-10")).toBeNull();
    expect(limitFor(limits, "2027-01")).toEqual(limits["2026-11"]);
    expect(limitFor(limits, "2027-02")).toEqual(limits["2027-02"]);
    expect(limitFor(limits, "2028-05")).toEqual(limits["2027-02"]);
  });
  it("前の版の計画しかない月は、限度 = income − goal として読み替える", () => {
    const merged = mergeLimits({}, { "2026-11": { income: 300000, goal: 50000 } });
    expect(merged).toEqual({ "2026-11": { limit: 250000 } });
  });
  it("同じ月に利用限度と前の版の計画があれば、利用限度を優先する", () => {
    const merged = mergeLimits(
      { "2027-02": { limit: 240000 } },
      { "2026-11": { income: 300000, goal: 50000 }, "2027-02": { income: 320000, goal: 80000 } },
    );
    expect(merged).toEqual({ "2026-11": { limit: 250000 }, "2027-02": { limit: 240000 } });
    expect(limitFor(merged, "2027-01")).toEqual({ limit: 250000 });
  });
});

describe("月の結果", () => {
  it("限度の中なら、のこりと余らせた額が出る", () => {
    const r = monthResult(250000, 200000);
    expect(r).toMatchObject({ limit: 250000, left: 50000, over: 0, remaining: 50000 });
  });
  it("限度をこえたら、こえた分とマイナスの余らせた額が出る", () => {
    const r = monthResult(250000, 262000);
    expect(r).toMatchObject({ left: 0, over: 12000, remaining: -12000 });
  });
});

describe("今日あといくら", () => {
  const today = new Date(2026, 10, 21, 9); // 11月は30日。21日なら残り10日
  it("今朝の残りを残りの日数で割り、今日使った分を引く", () => {
    const a = todayAllowance(
      100000,
      [
        { amount: 60000, date: at(2026, 11, 1), isFixed: true },
        { amount: 20000, date: at(2026, 11, 10) },
        { amount: 500, date: at(2026, 11, 21) },
      ],
      today,
    );
    expect(a).toMatchObject({ daysLeft: 10, perDay: 2000, spentToday: 500, leftToday: 1500, overToday: 0 });
    expect(a.nextPerDay).toBe(Math.floor(19500 / 9));
  });
  it("今日の分をこえたら 0。こえた額と、明日からの額を出す", () => {
    const a = todayAllowance(
      100000,
      [
        { amount: 80000, date: at(2026, 11, 5) },
        { amount: 2900, date: at(2026, 11, 21) },
      ],
      today,
    );
    expect(a).toMatchObject({ perDay: 2000, leftToday: 0, overToday: 900, nextPerDay: 1900 });
  });
  it("先の日付で記録された今月の固定費は、今日の分に数えない", () => {
    const a = todayAllowance(100000, [{ amount: 30000, date: at(2026, 11, 21), isFixed: true }], today);
    expect(a).toMatchObject({ perDay: 7000, spentToday: 0, leftToday: 7000 });
  });
  it("特別費は今日の分にも、利用限度にも数えない", () => {
    const a = todayAllowance(
      100000,
      [
        { amount: 150000, date: at(2026, 11, 21), isSpecial: true },
        { amount: 500, date: at(2026, 11, 21) },
      ],
      today,
    );
    expect(a).toMatchObject({ perDay: 10000, spentToday: 500, leftToday: 9500 });
  });
  it("月末は明日からの額が無い", () => {
    expect(todayAllowance(1000, [], new Date(2026, 10, 30)).nextPerDay).toBeNull();
  });
});

describe("あゆみ", () => {
  it("数え始めから今月までを新しい順に。余らせた額は締まった月だけ足し、こえた月はマイナスで数える", () => {
    const months = journey(
      limits,
      [
        { amount: 240000, date: at(2026, 11, 3) },
        { amount: 260000, date: at(2026, 12, 3) },
        { amount: 100000, date: at(2027, 1, 3) },
        { amount: 999999, date: at(2026, 10, 3) }, // 数え始めより前は数えない
      ],
      new Date(2027, 0, 15),
    );
    expect(months.map((m) => m.month)).toEqual(["2027-01", "2026-12", "2026-11"]);
    expect(months.map((m) => m.closed)).toEqual([false, true, true]);
    expect(months[1]).toMatchObject({ limit: 250000 });
    expect(months[1].result).toMatchObject({ over: 10000, remaining: -10000 });
    expect(totalRemaining(months)).toBe(10000 - 10000);
  });
  it("特別費は月の結果にも、これまでに余らせた額にも数えず、別に出す", () => {
    const months = journey(
      limits,
      [
        { amount: 240000, date: at(2026, 11, 3) },
        { amount: 120000, date: at(2026, 11, 20), isSpecial: true },
      ],
      new Date(2026, 11, 15),
    );
    expect(months[1]).toMatchObject({ month: "2026-11", special: 120000 });
    expect(months[1].result).toMatchObject({ over: 0, remaining: 10000 });
    expect(totalSpecial(months)).toBe(120000);
    expect(totalRemaining(months)).toBe(10000);
  });
  it("前の版の計画から読み替えた限度でも、過去の月がそのまま出る", () => {
    const merged = mergeLimits({}, { "2026-11": { income: 300000, goal: 50000 } });
    const months = journey(merged, [{ amount: 240000, date: at(2026, 11, 3) }], new Date(2026, 11, 15));
    expect(months[1]).toMatchObject({ month: "2026-11", limit: 250000 });
    expect(months[1].result.remaining).toBe(10000);
  });
  it("推移は今月までを古い順に。利用限度より前の月も、特別費も分けて出す", () => {
    const trend = spendingTrend(
      [
        { amount: 1000, date: at(2026, 9, 3) },
        { amount: 2000, date: at(2026, 11, 3) },
        { amount: 500, date: at(2026, 11, 4), isSpecial: true },
      ],
      3,
      new Date(2026, 10, 15),
    );
    expect(trend).toEqual([
      { month: "2026-09", normal: 1000, special: 0 },
      { month: "2026-10", normal: 0, special: 0 },
      { month: "2026-11", normal: 2000, special: 500 },
    ]);
  });
  it("利用限度がなければ空", () => {
    expect(journey({}, [])).toEqual([]);
  });
});

describe("暦の升", () => {
  const exps = [
    { amount: 80000, date: at(2026, 11, 27), isFixed: true },
    { amount: 3000, date: at(2026, 11, 1) },
    { amount: 2000, date: at(2026, 11, 2) },
    { amount: 1000, date: at(2026, 11, 2) },
    { amount: 30000, date: at(2026, 11, 3), isSpecial: true },
    { amount: 999, date: at(2026, 10, 31) },
  ];
  const days = dailyShares(170000, exps, 2026, 11, new Date(2026, 10, 4, 9));

  it("その月の日数だけ並び、ふだん・固定費・特別費を分けて数える", () => {
    expect(days).toHaveLength(30);
    expect(days[1]).toMatchObject({ key: "2026-11-02", normal: 3000, fixed: 0, special: 0 });
    expect(days[2]).toMatchObject({ normal: 0, special: 30000 });
    expect(days[26]).toMatchObject({ normal: 0, fixed: 80000 });
  });
  it("その日の分は、固定費を先に引いた残りを、その朝から月末までの日数で割る", () => {
    // 1日：(170000 − 80000) ÷ 30
    expect(days[0].share).toBe(3000);
    // 3日：(90000 − 6000) ÷ 28
    expect(days[2].share).toBe(3000);
  });
  it("ちょきんの「今日の分」と同じ額になる", () => {
    const today = new Date(2026, 10, 4, 9);
    expect(days[3].share).toBe(todayAllowance(170000, exps.slice(0, 5), today).perDay);
  });
  it("過ぎた日でふだんの支出が無い日を、使わなかった日として数える（特別費だけの日も含む）", () => {
    expect(days.map((d) => d.when).slice(2, 5)).toEqual(["past", "today", "future"]);
    expect(quietDays(days)).toBe(1);
  });
  it("利用限度が無ければ、その日の分は無い", () => {
    expect(dailyShares(null, exps, 2026, 11)[0].share).toBeNull();
  });
});

describe("月末の見込み", () => {
  it("ふだんの支出だけを今日までのペースで伸ばし、固定費と特別費は伸ばさない", () => {
    const o = monthOutlook(
      250000,
      [{ amount: 80000, isFixed: true }, { amount: 30000 }, { amount: 100000, isSpecial: true }],
      new Date(2026, 10, 10, 12),
    );
    // 30000 ÷ 10日 × 30日 = 90000、＋ 固定費 80000。限度 250000 − 170000 = 80000 余らせる見込み
    expect(o).toMatchObject({ elapsed: 10, days: 30, spent: 170000, remaining: 80000 });
  });
  it("ペースが速ければ、限度をこえる見込みになる", () => {
    const o = monthOutlook(250000, [{ amount: 100000 }], new Date(2026, 10, 10, 12));
    expect(o.spent).toBe(300000);
    expect(o.remaining).toBe(-50000);
  });
});
