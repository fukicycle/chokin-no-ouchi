// 利用限度の計算。
//
// その月に使っていい額（利用限度）を1つ決める。収入は記録しない。
//   のこり = 利用限度 − 使った額（こえたらマイナス）
//   余らせた額 = 利用限度 − 使った額（月を締めたときの読み方。実際の貯金額ではない）
//
// 特別費（isSpecial。車検・結婚式など）は、ふだんの暮らしの外の出費なので
//   ・利用限度・今日の分・月ごとの判定には数えず、別に表示する
//
// 利用限度は budgets/{familyId}/limits/{YYYY-MM} に「その月から有効」として残す。
// 前の版の計画 budgets/{familyId}/plans/{YYYY-MM} { income, goal } しかない月は、
// 利用限度 = income − goal として読み替える（移行はしない。古い計画は消さない）。
// いちばん古い利用限度（読み替えを含む）の月から数え始め、それより前の月は数えない。
import type { Expense } from "../data/types";
import { addMonths, daysInMonth, parseMonthKey, toMonthKey, type MonthKey } from "./months";
import { dayKey } from "./format";

/** その月から有効な利用限度 */
export type MonthlyLimit = { limit: number };
export type Limits = Record<MonthKey, MonthlyLimit>;

/** 前の版の計画（読み替えのためだけに残す） */
export type LegacyPlan = { income: number; goal: number };
export type LegacyPlans = Record<MonthKey, LegacyPlan>;

/**
 * 利用限度と、前の版の計画を1つの並びにする。
 * 同じ月に両方あれば利用限度を優先し、計画しかない月は income − goal を限度として読む。
 */
export const mergeLimits = (limits: Limits, legacyPlans: LegacyPlans): Limits => {
  const merged: Limits = {};
  for (const [month, plan] of Object.entries(legacyPlans)) {
    merged[month] = { limit: Math.max(0, plan.income - plan.goal) };
  }
  for (const [month, entry] of Object.entries(limits)) {
    merged[month] = entry;
  }
  return merged;
};

/** 数え始めの月（いちばん古い利用限度）。無ければ null */
export const startMonth = (limits: Limits): MonthKey | null => Object.keys(limits).sort()[0] ?? null;

/** その月に有効な利用限度（その月以前でいちばん新しいもの）。数え始めより前の月は null */
export const limitFor = (limits: Limits, month: MonthKey): MonthlyLimit | null => {
  const key = Object.keys(limits)
    .filter((k) => k <= month)
    .sort()
    .pop();
  return key ? limits[key] : null;
};

export type MonthResult = {
  /** 利用限度 */
  limit: number;
  spent: number;
  /** のこり（限度をこえたら 0） */
  left: number;
  /** 限度をこえた額 */
  over: number;
  /** 余らせた額 = 利用限度 − 使った額（こえたらマイナス。実際の貯金額ではない） */
  remaining: number;
};

export const monthResult = (limit: number, spent: number): MonthResult => ({
  limit,
  spent,
  left: Math.max(0, limit - spent),
  over: Math.max(0, spent - limit),
  remaining: limit - spent,
});

export const sumAmount = (expenses: Pick<Expense, "amount">[]) =>
  expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);

type Flagged = Pick<Expense, "amount" | "isSpecial">;
/** ふだんの支出の合計（特別費を除く） */
export const sumNormal = (expenses: Flagged[]) => sumAmount(expenses.filter((e) => !e.isSpecial));
/** 特別費の合計 */
export const sumSpecial = (expenses: Flagged[]) => sumAmount(expenses.filter((e) => e.isSpecial));

export type TodayAllowance = {
  /** 月末までの日数（今日を含む） */
  daysLeft: number;
  /** 今日使える額（今朝の時点の残りを、残りの日数で割ったもの） */
  perDay: number;
  /** 今日すでに使った額（固定費は含めない） */
  spentToday: number;
  /** 今日あと使える額（こえたら 0） */
  leftToday: number;
  /** 今日の分をこえた額 */
  overToday: number;
  /** 明日からの1日あたり（今日が月末なら null） */
  nextPerDay: number | null;
};

/**
 * 今日あといくら使えるか。
 * 固定費は月の初めにその月の分がすべて記録されるので、残りはふだんの支出だけで分ければよい。
 */
export const todayAllowance = (
  limit: number,
  allMonthExpenses: Pick<Expense, "amount" | "date" | "isFixed" | "isSpecial">[],
  today = new Date(),
): TodayAllowance => {
  const monthExpenses = allMonthExpenses.filter((e) => !e.isSpecial);
  const key = dayKey(today);
  const daysLeft = daysInMonth(today.getFullYear(), today.getMonth() + 1) - today.getDate() + 1;
  const spent = sumAmount(monthExpenses);
  const spentToday = sumAmount(monthExpenses.filter((e) => !e.isFixed && dayKey(new Date(e.date)) === key));
  // 今朝の時点の残り
  const leftThisMorning = Math.max(0, limit - (spent - spentToday));
  const perDay = Math.floor(leftThisMorning / daysLeft);
  const leftNow = Math.max(0, limit - spent);
  return {
    daysLeft,
    perDay,
    spentToday,
    leftToday: Math.max(0, perDay - spentToday),
    overToday: Math.max(0, spentToday - perDay),
    nextPerDay: daysLeft > 1 ? Math.floor(leftNow / (daysLeft - 1)) : null,
  };
};

export type JourneyMonth = {
  month: MonthKey;
  /** その月の利用限度 */
  limit: number;
  /** ふだんの支出での結果（特別費は数えない） */
  result: MonthResult;
  /** その月の特別費（限度には数えず、別に表示する） */
  special: number;
  /** 締まった月（先月まで） */
  closed: boolean;
};

type Dated = Pick<Expense, "amount" | "date" | "isSpecial">;

const byMonth = (expenses: Dated[]) => {
  const normal = new Map<MonthKey, number>();
  const special = new Map<MonthKey, number>();
  for (const e of expenses) {
    const m = toMonthKey(new Date(e.date));
    const into = e.isSpecial ? special : normal;
    into.set(m, (into.get(m) ?? 0) + (Number(e.amount) || 0));
  }
  return { normal, special };
};

/** 数え始めの月から今月までの、月ごとの結果（新しい順） */
export const journey = (limits: Limits, expenses: Dated[], today = new Date()): JourneyMonth[] => {
  const first = startMonth(limits);
  if (!first) return [];
  const { normal, special } = byMonth(expenses);
  const current = toMonthKey(today);
  const months: JourneyMonth[] = [];
  for (let m = first; m <= current; m = addMonths(m, 1)) {
    const entry = limitFor(limits, m)!;
    months.push({
      month: m,
      limit: entry.limit,
      result: monthResult(entry.limit, normal.get(m) ?? 0),
      special: special.get(m) ?? 0,
      closed: m < current,
    });
  }
  return months.reverse();
};

/**
 * これまでに余らせた額（締まった月だけ。限度をこえた月はマイナスで数える）。
 * 特別費は引かない（限度の外の出費として別に表示する）。実際の貯金額ではない。
 */
export const totalRemaining = (months: JourneyMonth[]) =>
  months.filter((m) => m.closed).reduce((s, m) => s + m.result.remaining, 0);

/** これまでの特別費（締まった月だけ） */
export const totalSpecial = (months: JourneyMonth[]) =>
  months.filter((m) => m.closed).reduce((s, m) => s + m.special, 0);

export type TrendMonth = { month: MonthKey; normal: number; special: number };

/** 使ったお金の推移。今月までの count ヶ月（古い順）。利用限度を決める前の月も含む */
export const spendingTrend = (expenses: Dated[], count = 12, today = new Date()): TrendMonth[] => {
  const { normal, special } = byMonth(expenses);
  const current = toMonthKey(today);
  return Array.from({ length: count }, (_, i) => {
    const month = addMonths(current, i - (count - 1));
    return { month, normal: normal.get(month) ?? 0, special: special.get(month) ?? 0 };
  });
};

export const monthStart = (month: MonthKey) => {
  const { year, month: m } = parseMonthKey(month);
  return new Date(year, m - 1, 1);
};

export type DayShare = {
  /** "YYYY-MM-DD" */
  key: string;
  day: number;
  /** ふだんの支出（固定費・特別費を除く）。暦の升に満ちる分 */
  normal: number;
  /** その日付の固定費 */
  fixed: number;
  /** その日付の特別費 */
  special: number;
  /**
   * その日の分（その日の朝の残り ÷ 月末までの日数）。「ちょきん」の「今日の分」と同じ数え方なので、
   * 過去の日は「その日に画面で見ていた額」になる。利用限度がなければ null
   */
  share: number | null;
  when: "past" | "today" | "future";
};

/**
 * 暦の升ごとの数字。
 * 固定費は月の初めにその月の分がすべて記録されるので、月の最初から残りの外にある（todayAllowance と同じ）。
 * 特別費はどこにも数えない（印だけ付ける）。
 */
export const dailyShares = (
  limit: number | null,
  monthExpenses: Pick<Expense, "amount" | "date" | "isFixed" | "isSpecial">[],
  year: number,
  month: number,
  today = new Date(),
): DayShare[] => {
  const days = daysInMonth(year, month);
  const normal = new Map<number, number>();
  const fixed = new Map<number, number>();
  const special = new Map<number, number>();
  let fixedTotal = 0;
  for (const e of monthExpenses) {
    const d = new Date(e.date);
    if (d.getFullYear() !== year || d.getMonth() + 1 !== month) continue;
    const amount = Number(e.amount) || 0;
    const into = e.isSpecial ? special : e.isFixed ? fixed : normal;
    into.set(d.getDate(), (into.get(d.getDate()) ?? 0) + amount);
    if (e.isFixed && !e.isSpecial) fixedTotal += amount;
  }
  const todayKey = dayKey(today);
  const result: DayShare[] = [];
  let before = 0;
  for (let day = 1; day <= days; day++) {
    const key = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const spent = normal.get(day) ?? 0;
    result.push({
      key,
      day,
      normal: spent,
      fixed: fixed.get(day) ?? 0,
      special: special.get(day) ?? 0,
      share: limit === null ? null : Math.floor(Math.max(0, limit - fixedTotal - before) / (days - day + 1)),
      when: key < todayKey ? "past" : key === todayKey ? "today" : "future",
    });
    before += spent;
  }
  return result;
};

/** 使わなかった日（過ぎた日で、ふだんの支出が 0 の日）の数 */
export const quietDays = (days: DayShare[]) => days.filter((d) => d.when === "past" && d.normal === 0).length;

export type Outlook = {
  /** 今日までの日数（今日を含む） */
  elapsed: number;
  days: number;
  /** このままのペースで使ったときの、月の使ったお金（固定費を含む。特別費は含めない） */
  spent: number;
  /** 月末に余らせる見込み（利用限度 − 使ったお金の見込み。こえる見込みならマイナス） */
  remaining: number;
};

/**
 * 月末の見込み。ふだんの支出だけを「今日までのペース」で月末まで伸ばし、固定費はそのまま足す
 * （固定費は月の初めに全部記録されるので、伸ばすと二重に数えてしまう）。特別費は数えない。
 */
export const monthOutlook = (
  limit: number,
  monthExpenses: Pick<Expense, "amount" | "isFixed" | "isSpecial">[],
  today = new Date(),
): Outlook => {
  const days = daysInMonth(today.getFullYear(), today.getMonth() + 1);
  const elapsed = today.getDate();
  const normal = monthExpenses.filter((e) => !e.isSpecial);
  const fixed = sumAmount(normal.filter((e) => e.isFixed));
  const variable = sumAmount(normal.filter((e) => !e.isFixed));
  const spent = fixed + Math.round((variable / elapsed) * days);
  return { elapsed, days, spent, remaining: limit - spent };
};
