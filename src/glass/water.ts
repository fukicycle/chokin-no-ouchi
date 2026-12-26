// 器の水の動き。高さは目標へ、傾きは水平へ、ばねで戻る。
// 動きは先に全部計算して、CSS のアニメーションに渡す（Vessel.tsx）。画面を動かすのはブラウザの描画係なので、
// アプリの計算が混んでいても、iPhone でもなめらかに動く。

export type Water = {
  /** 底からの高さ（px）と、その速さ */
  level: number;
  speed: number;
  /** 器の端での、水平からのずれ（px）と、その速さ。＋で左が下がる */
  tilt: number;
  swing: number;
};

export const stillWater = (level: number): Water => ({ level, speed: 0, tilt: 0, swing: 0 });

/** ゆれの速さ（1秒あたりの角度）と、おさまる早さ */
const RATE = 5.6;
const CALM = 1.2;
/** 大きくゆれても器からはみ出さない傾き */
const LIMIT = 14;
/** 計算の刻みと、アニメーションのコマの間隔（秒） */
const STEP = 1 / 240;
const EVERY = 8;
export const FRAME = STEP * EVERY;
/** これより長くは動かさない */
const LONGEST = 6;

/** 目標の高さで静まるまでの動き。FRAME 秒ごとの様子が並び、最後は必ず静かな水 */
export function settle(from: Water, target: number): Water[] {
  const w = { ...from };
  const frames = [{ ...w }];
  for (let i = 1; i < LONGEST / STEP; i++) {
    w.speed += ((target - w.level) * 14 - w.speed * 6.4) * STEP;
    w.level += w.speed * STEP;
    w.swing += (-w.tilt * RATE ** 2 - 2 * CALM * w.swing) * STEP;
    w.tilt += w.swing * STEP;
    if (Math.abs(w.tilt) > LIMIT) {
      w.tilt = Math.sign(w.tilt) * LIMIT;
      w.swing = 0;
    }
    if (i % EVERY) continue;
    frames.push({ ...w });
    const rest = Math.abs(target - w.level) + Math.abs(w.speed) * 0.2;
    if (rest < 0.15 && Math.abs(w.tilt) + Math.abs(w.swing) / RATE < 0.15) break;
  }
  frames.push(stillWater(target));
  return frames;
}
