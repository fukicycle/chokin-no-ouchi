// ちょきん：利用限度だけを見る画面。開いてすぐ「今月の限度はあといくらか」「今日あといくら使えるか」
// 「このままだと月末に限度をいくら余らせるか」が分かる。
//
// 置かないもの：今日の支出の一覧。限度の画面に「何に使ったか」が混ざると、見る目的がぼやける。
// 記録できたかはトーストで分かり、確かめたり直したりするのは「きろく」の暦（今日の升）で行う。
//
// 何をどこに置くか
// - まとめの札（ガラスは一画面にこの一枚）：今月の利用限度と、そののこり。
//   帯は限度に対する「つかった／のこり」の2区分。限度をこえた分は赤く伸びる
// - 特別費（車検・結婚式など）は帯にも数字にも数えない。あった月だけ、札の下に一行で知らせる
// - 今日つかえるお金：買う前にここを見る。札のすぐ下、スクロールしなくても見える所に、数字を大きく
// - 月末の見込み：ふだんの支出を今日までのペースで月末まで伸ばしたとき、限度をいくら余らせるか（monthOutlook）。
//   棒は余らせる見込み（まだ決まっていないので輪郭だけ）、細い印は利用限度。
//   形は「あゆみ」の月ごとの棒と同じ。月末にそのまま、あゆみに並ぶものだと分かるように
//   今日の分の下に置く（今日の分の中で暮らすと、この見込みが守られる、という順に読める）
// - 記録するボタンは右下（AppShell）。この画面に主ボタンは足さない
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
        <Summary month={m} result={limit !== null ? monthResult(limit, spent) : null} special={special} />
      ) : (
        <section className="summary fk-glass" aria-label="利用限度">
          <div className="fk-glass-bd" />
          <div className="fk-glass-in">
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

      <section className="today" aria-label="今日つかえるお金">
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
        <section className="block" aria-label="月末の見込み">
          <h2 className="block-title">月末の見込み</h2>
          <Outlook limit={limit} expenses={expenses} today={today} loading={loading} />
        </section>
      )}
    </div>
  );
}

function Summary({ month, result, special }: { month: number; result: MonthResult | null; special: number }) {
  const waiting = !result;
  const over = result?.over ?? 0;
  return (
    <section className="summary fk-glass" aria-label="今月の利用限度">
      <div className="fk-glass-bd" />
      <div className="fk-glass-in">
        <p className="summary-label">{month}月の利用限度のこり</p>
        <p className="summary-amount">
          <Amount
            value={result?.remaining ?? 0}
            loading={waiting}
            className={over > 0 ? "is-eaten" : "fk-gradient-text"}
          />
        </p>
        <p className={over > 0 ? "summary-state is-eaten" : "summary-state"}>
          {waiting ? (
            "　"
          ) : over > 0 ? (
            <>
              <Icon name="warning" size="sm" />
              利用限度 {result ? formatYen(result.limit) : ""} を {formatYen(over)} こえています
            </>
          ) : (
            <>
              <Icon name="check" size="sm" />
              利用限度 {result ? formatYen(result.limit) : ""} の中です
            </>
          )}
        </p>

        <Flow result={result} />
        {/* 特別費があった月だけ知らせる。場所はいつも取っておく（届いたときに下が動かないように） */}
        <p className="summary-special">
          {special > 0 ? `ほかに特別費 ${formatYen(special)}（限度には数えていません）` : "　"}
        </p>
      </div>
    </section>
  );
}

/** 利用限度に対する帯。「つかった／のこり」の2区分で、限度をこえた分は赤く伸びる */
function Flow({ result }: { result: MonthResult | null }) {
  const scale = Math.max(1, result?.limit ?? 0, result?.spent ?? 0);
  const pct = (n: number) => `${Math.min(100, Math.max(0, (n / scale) * 100))}%`;
  const limit = result?.limit ?? 0;
  const spent = result?.spent ?? 0;
  const over = result?.over ?? 0;
  return (
    <>
      <div
        className="flow"
        role="img"
        aria-label={
          result
            ? `利用限度 ${formatYen(limit)} のうち、つかった ${formatYen(spent)}、のこり ${formatYen(result.left)}`
            : undefined
        }
      >
        <span className="flow-spent" style={{ width: pct(Math.min(spent, limit)) }} />
        {over > 0 && <span className="flow-over" style={{ left: pct(limit), width: pct(over) }} />}
      </div>
      <dl className="flow-legend">
        <div>
          <dt>
            <i className="swatch swatch--spent" />
            つかった
          </dt>
          <dd>
            <Amount value={spent} loading={!result} />
          </dd>
        </div>
        <div>
          <dt>
            <i className="swatch swatch--left" />
            のこり
          </dt>
          <dd>
            <Amount value={result?.left ?? 0} loading={!result} />
          </dd>
        </div>
      </dl>
    </>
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
