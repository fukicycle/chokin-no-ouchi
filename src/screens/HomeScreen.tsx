// ちょきん：利用限度だけを見る画面。開いてすぐ「今月の限度はあといくらか」「今日あといくら使えるか」
// 「このままだと月末に限度をいくら余らせるか」が分かる。
//
// 置かないもの：今日の支出の一覧。限度の画面に「何に使ったか」が混ざると、見る目的がぼやける。
// 記録できたかはトーストで分かり、確かめたり直したりするのは「きろく」の暦（今日の升）で行う。
//
// 何をどこに置くか
// - ガラスの器（いちばん上）：器の大きさが今月の利用限度、水が残っているお金。使うと水が減る。
//   右の内側に、計量カップのような目盛り。点線は「今日はここまで」＝今日の分を使い切ったときの水の高さで、
//   水面から点線までが、今日つかえるお金。数字を読まなくても、残りの多さと今日の余裕が見える
//   数字は文字の色。残っているお金の色（翡翠）は水のほうが受け持つ（水の上でも数字が読めるように）
// - 特別費（車検・結婚式など）は水にも数字にも数えない。あった月だけ、数字の下の文で知らせる
// - 今日つかえるお金：買う前にここを見る。器のすぐ下、スクロールしなくても見える所に、数字を大きく
// - 月末の見込み：ふだんの支出を今日までのペースで月末まで伸ばしたとき、限度をいくら余らせるか（monthOutlook）。
//   管の水は余らせる見込み（まだ決まっていないので薄く、輪郭を付ける）、細い印は利用限度。
//   形は「あゆみ」の月ごとの管と同じ。月末にそのまま、あゆみに並ぶものだと分かるように
// - 記録するボタンは右下（AppShell）。この画面に主ボタンは足さない
import type { CSSProperties } from "react";
import { useNavigate } from "react-router";
import { useExpensesInRange } from "../data/hooks";
import type { Expense } from "../data/types";
import { useLimits } from "../data/plan";
import { formatYen } from "../lib/format";
import { monthRange, parseMonthKey } from "../lib/months";
import {
  limitFor,
  monthOutlook,
  monthResult,
  sumNormal,
  sumSpecial,
  todayAllowance,
  type MonthResult,
} from "../lib/savings";
import { dayKeyToDate, useToday } from "../lib/useToday";
import { Vessel } from "../glass/Vessel";
import { Amount } from "../ui/Amount";
import { Icon } from "../ui/Icon";

export function HomeScreen() {
  const todayKey = useToday();
  const today = dayKeyToDate(todayKey);
  const month = todayKey.slice(0, 7);
  const { year, month: m } = parseMonthKey(month);
  const { start, end } = monthRange(year, m);
  const { expenses, loading: expensesLoading } = useExpensesInRange(start, end);
  const { limits, legacyBudget, loading: limitsLoading } = useLimits();
  const navigate = useNavigate();

  const loading = expensesLoading || limitsLoading;
  const entry = limitFor(limits, month);
  const limit = entry?.limit ?? null;
  // 特別費は利用限度に数えない
  const spent = sumNormal(expenses);
  const special = sumSpecial(expenses);

  return (
    <div className="page home">
      {loading || limit !== null ? (
        <Summary
          month={m}
          result={!loading && limit !== null ? monthResult(limit, spent) : null}
          special={special}
          leftToday={limit !== null ? todayAllowance(limit, expenses, today).leftToday : 0}
        />
      ) : (
        <section className="plate" aria-label="利用限度">
          <div>
            <p className="summary-label">利用限度がまだありません</p>
            <p className="lead">
              今月の利用限度を決めると、今日あといくら使えるかが分かります。
              {legacyBudget > 0 && `いままでの月の予算は ${formatYen(legacyBudget)} でした。`}
            </p>
            <button className="fk-button fk-button--block" onClick={() => navigate("/settings/plan")}>
              利用限度を決める
              <Icon name="forward" size="sm" />
            </button>
          </div>
        </section>
      )}

      <section className="plate" aria-label="今日つかえるお金">
        <h2 className="block-title">
          {limit !== null || loading ? "今日つかえるお金" : `${m}月につかったお金`}
        </h2>
        {limit !== null || loading ? (
          <Today limit={limit} expenses={expenses} today={today} loading={loading} />
        ) : (
          <p className="today-amount">
            <Amount value={spent} />
          </p>
        )}
      </section>

      {(limit !== null || loading) && (
        <section className="plate" aria-label="月末の見込み">
          <h2 className="block-title">月末の見込み</h2>
          <Outlook limit={limit} expenses={expenses} today={today} loading={loading} />
        </section>
      )}
    </div>
  );
}

/** 目盛りの間隔：限度を3〜6つに分ける、きりのいい額 */
const markStep = (limit: number) => {
  const unit = 10 ** Math.floor(Math.log10(Math.max(1, limit)));
  return [0.2, 0.25, 0.5, 1, 2].map((k) => k * unit).find((s) => limit / s <= 6) ?? unit;
};
const inMan = (n: number) => (n >= 10000 ? `${Number((n / 10000).toFixed(1))}万` : n.toLocaleString("ja-JP"));

function Summary({
  month,
  result,
  special,
  leftToday,
}: {
  month: number;
  result: MonthResult | null;
  special: number;
  leftToday: number;
}) {
  const over = result?.over ?? 0;
  const limit = result?.limit ?? 0;
  const step = markStep(limit);
  const marks = limit > 0 ? Array.from({ length: Math.floor(limit / step) }, (_, i) => (i + 1) * step) : [];
  // 今日の分を使い切ったときの水の高さ。今日の分が残っていなければ引かない
  const todayLine = result && leftToday > 0 ? (result.left - leftToday) / limit : null;
  return (
    <Vessel fill={result ? result.left / Math.max(1, limit) : null} label="今月の利用限度">
      {marks.map((n) => (
        <span key={n} className="mark" style={{ "--at": n / limit } as CSSProperties} aria-hidden="true">
          {inMan(n)}
        </span>
      ))}
      {todayLine !== null && (
        <span className="mark mark--today" style={{ "--at": todayLine } as CSSProperties} aria-hidden="true">
          今日はここまで
        </span>
      )}
      <p className="vessel-label">{month}月の利用限度のこり</p>
      <p className="vessel-amount">
        <Amount
          value={result?.remaining ?? 0}
          loading={!result}
          className={over > 0 ? "is-eaten" : undefined}
        />
      </p>
      <p className={over > 0 ? "vessel-state is-eaten" : "vessel-state"}>
        {over > 0 && `利用限度を ${formatYen(over)} こえています。`}
        {special > 0 && `ほかに特別費 ${formatYen(special)}（限度には数えていません）`}
      </p>
      <dl className="vessel-foot">
        <div>
          <dt>つかった</dt>
          <dd>
            <Amount value={result?.spent ?? 0} loading={!result} />
          </dd>
        </div>
        <div>
          <dt>利用限度</dt>
          <dd>
            <Amount value={limit} loading={!result} />
          </dd>
        </div>
      </dl>
    </Vessel>
  );
}

function Today({
  limit,
  expenses,
  today,
  loading,
}: {
  limit: number | null;
  expenses: Expense[];
  today: Date;
  loading: boolean;
}) {
  const a = todayAllowance(limit ?? 0, expenses, today);
  const waiting = loading || limit === null;
  const usedUp = limit !== null && sumNormal(expenses) >= limit;
  return (
    <>
      <p className="today-amount">
        <span className="today-prefix">あと</span>
        <Amount value={a.leftToday} loading={waiting} />
      </p>
      <p className="today-note">
        {waiting
          ? "　"
          : usedUp
            ? "今月の利用限度は使い切りました。ここから先は限度をこえていきます"
            : a.overToday > 0
              ? a.nextPerDay === null
                ? `今日の分を ${formatYen(a.overToday)} こえました`
                : `今日の分を ${formatYen(a.overToday)} こえました。明日からは1日 ${formatYen(a.nextPerDay)}`
              : `今日の分は ${formatYen(a.perDay)}。月末まで${a.daysLeft}日、この中なら限度の中です`}
      </p>
    </>
  );
}

function Outlook({
  limit,
  expenses,
  today,
  loading,
}: {
  limit: number | null;
  expenses: Expense[];
  today: Date;
  loading: boolean;
}) {
  const waiting = loading || limit === null;
  const o = limit !== null ? monthOutlook(limit, expenses, today) : null;
  const remaining = o?.remaining ?? 0;
  const scale = Math.max(1, limit ?? 0, remaining) * 1.15;
  const pct = (n: number) => `${Math.min(100, Math.max(0, (n / scale) * 100))}%`;
  const early = o !== null && o.elapsed <= 3 ? "まだ月の初めなので、ここから大きく変わります。" : "";
  const note =
    waiting || !o
      ? "　"
      : remaining < 0
        ? `${early}このままだと、利用限度を ${formatYen(-remaining)} こえる見込みです。今日の分の中で暮らせば限度の中に収まります`
        : `${early}このままのペースなら、利用限度を ${formatYen(remaining)} 余らせる見込みです`;
  return (
    <>
      <p className="outlook-amount">
        <Amount
          value={remaining}
          loading={waiting}
          className={remaining < 0 ? "is-eaten" : "outlook-saving"}
        />
      </p>
      <span
        className="month-track outlook-track"
        role="img"
        aria-label={
          o && limit !== null
            ? `利用限度 ${formatYen(limit)} に対して、余らせる見込み ${formatYen(remaining)}`
            : undefined
        }
      >
        {!waiting && remaining > 0 && (
          <span className="month-fill month-fill--open" style={{ width: pct(remaining) }} />
        )}
        <span className="month-goal" style={{ left: pct(limit ?? 0) }} />
      </span>
      <p className={o && remaining < 0 ? "today-note is-short" : "today-note"}>{note}</p>
    </>
  );
}
