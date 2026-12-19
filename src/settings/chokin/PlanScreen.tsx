// 今月の利用限度。家族で共有する。その月に使っていい額を1つだけ決める（収入は記録しない）。
// 固定費を引いた「ふだん使えるのは」を打ちながら下に出す（決めた結果がその場で見える）。
// 保存はいちばん下。今月の分から有効になり、先月までの「あゆみ」は変わらない。
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { useFixedCosts } from "../../data/hooks";
import { useLimits } from "../../data/plan";
import { formatYen } from "../../lib/format";
import { toMonthKey } from "../../lib/months";
import { limitFor, startMonth } from "../../lib/savings";
import { useFeedback } from "../../ui/Feedback";

export function PlanScreen() {
  const { limits, legacyBudget, loading, saveLimit } = useLimits();
  if (loading) return null;
  const current = limitFor(limits, toMonthKey(new Date()));
  return (
    <LimitForm
      key={current ? String(current.limit) : "new"}
      initial={current?.limit ?? null}
      first={startMonth(limits) === null}
      legacyBudget={legacyBudget}
      save={saveLimit}
    />
  );
}

function LimitForm({
  initial,
  first,
  legacyBudget,
  save,
}: {
  initial: number | null;
  first: boolean;
  legacyBudget: number;
  save: (limit: number) => Promise<void>;
}) {
  const { fixedCosts } = useFixedCosts();
  const { toast } = useFeedback();
  const navigate = useNavigate();
  const [limit, setLimit] = useState(initial ? String(initial) : "");

  const value = Number(limit) || 0;
  const fixed = fixedCosts.reduce((s, f) => s + f.amount, 0);
  const valid = value > 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    await save(value);
    toast({ message: "利用限度を保存しました" });
    navigate(-1);
  };

  return (
    <form className="page form" onSubmit={submit}>
      <p className="lead">
        その月に使っていい額を決めます。収入は記録しません。家族全員に同じ利用限度が出ます。
      </p>
      <label className="field">
        <span className="field-label">今月の利用限度（円）</span>
        <input
          className="fk-input field-amount"
          type="number"
          inputMode="numeric"
          min="0"
          required
          value={limit}
          onChange={(e) => setLimit(e.target.value)}
          placeholder="例：250000"
        />
      </label>

      {/* 高さを決めておく（打っている途中で下のボタンが動かないように） */}
      <div className="plan-result" aria-live="polite">
        <span className="plan-result-label">ふだん使えるのは</span>
        <span className="plan-result-value">{value > 0 ? formatYen(Math.max(0, value - fixed)) : "—"}</span>
        <span className="plan-result-note">
          {value <= 0
            ? legacyBudget > 0
              ? `いままでの月の予算は ${formatYen(legacyBudget)} でした`
              : "利用限度を入れると出ます"
            : fixed > 0
              ? `固定費 ${formatYen(fixed)} を引いた額です`
              : "固定費もこの中から出します"}
        </span>
      </div>

      <p className="hint">
        {first
          ? "保存した今月から、限度に対して余らせた額を数え始めます。"
          : "今月の分から変わります。先月までの「あゆみ」は変わりません。"}
      </p>
      <button className="fk-button fk-button--primary fk-button--block form-submit" disabled={!valid}>
        保存する
      </button>
    </form>
  );
}
