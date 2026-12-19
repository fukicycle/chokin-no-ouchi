// 利用限度（家族で共有）。budgets/{familyId} に置く。
//   limits/{YYYY-MM} … その月から有効な利用限度 { limit }（計算は src/lib/savings.ts）
//   plans/{YYYY-MM}  … 前の版の計画 { income, goal }。消さずに、限度 = income − goal として読み替える
//   monthlyBudget …… 利用限度そのもの。v2 もこの値を読むので、いつもそろえておく
//   notes/{YYYY-MM-DD} 日ごとのメモ（src/data/notes.ts）。増えていくので、限度を読むときは budgets ごとではなく
//                      limits・plans・monthlyBudget だけを購読する
import { onValue, ref, update } from "firebase/database";
import { useCallback } from "react";
import { useAuth } from "../auth/AuthProvider";
import { database } from "../firebase/config";
import { toMonthKey } from "../lib/months";
import {
  mergeLimits,
  type LegacyPlan,
  type LegacyPlans,
  type Limits,
  type MonthlyLimit,
} from "../lib/savings";
import { useLive } from "./useLive";

type BudgetDoc = { limits: Limits; legacyBudget: number };
const EMPTY: BudgetDoc = { limits: {}, legacyBudget: 0 };

const toLimits = (raw: unknown): Limits => {
  const limits: Limits = {};
  for (const [month, v] of Object.entries((raw ?? {}) as Record<string, Partial<MonthlyLimit>>)) {
    if (/^\d{4}-\d{2}$/.test(month) && v && Number(v.limit) > 0) {
      limits[month] = { limit: Number(v.limit) };
    }
  }
  return limits;
};

const toLegacyPlans = (raw: unknown): LegacyPlans => {
  const plans: LegacyPlans = {};
  for (const [month, v] of Object.entries((raw ?? {}) as Record<string, Partial<LegacyPlan>>)) {
    if (/^\d{4}-\d{2}$/.test(month) && v && Number(v.income) > 0) {
      plans[month] = { income: Number(v.income) || 0, goal: Number(v.goal) || 0 };
    }
  }
  return plans;
};

export function useLimits() {
  const { familyId } = useAuth();
  const { value, loading } = useLive<BudgetDoc>(
    familyId ? `limits|${familyId}` : null,
    (set) => {
      // 3つの場所を購読し、全部そろってから渡す（片方だけで「限度が無い」と描かないように）
      let limits: Limits | undefined;
      let legacyPlans: LegacyPlans | undefined;
      let legacy: number | undefined;
      const emit = () =>
        limits !== undefined &&
        legacyPlans !== undefined &&
        legacy !== undefined &&
        set({ limits: mergeLimits(limits, legacyPlans), legacyBudget: legacy });
      const offLimits = onValue(ref(database, `budgets/${familyId}/limits`), (s) => {
        limits = toLimits(s.val());
        emit();
      });
      const offPlans = onValue(ref(database, `budgets/${familyId}/plans`), (s) => {
        legacyPlans = toLegacyPlans(s.val());
        emit();
      });
      const offLegacy = onValue(ref(database, `budgets/${familyId}/monthlyBudget`), (s) => {
        legacy = Number(s.val()) || 0;
        emit();
      });
      return () => {
        offLimits();
        offPlans();
        offLegacy();
      };
    },
    EMPTY,
  );

  /** 今月から有効な利用限度として保存する（先月までの結果は変わらない。古い計画は消さない） */
  const saveLimit = useCallback(
    async (limit: number) => {
      if (!familyId) return;
      await update(ref(database, `budgets/${familyId}`), {
        [`limits/${toMonthKey(new Date())}`]: { limit },
        monthlyBudget: limit,
      });
    },
    [familyId],
  );

  return { limits: value.limits, legacyBudget: value.legacyBudget, loading, saveLimit };
}
