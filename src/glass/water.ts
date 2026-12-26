// 器の水のゆれ。高さは目標へ、うねり（1〜4次）は 0 へ、ばねで戻る。止まったら計算もやめる（電池のため）。
import type { Waves } from "./renderer";

export type Water = {
  level: number;
  speed: number;
  target: number;
  waves: Waves;
  speeds: Waves;
  /** 水の中の光の網の進み具合。ゆれている間だけ進む */
  phase: number;
};

export const stillWater = (level: number): Water => ({
  level,
  speed: 0,
  target: level,
  waves: [0, 0, 0, 0],
  speeds: [0, 0, 0, 0],
  phase: 0,
});

// うねりの速さ（1秒あたりの角度）と、おさまる早さ。細かいうねりほど速く、早く消える
const RATE = [5.2, 8.2, 10.6, 14.2];
const CALM = [1.15, 1.7, 2.3, 3.2];
/** 大きくゆれても器からはみ出さない高さ */
const LIMIT = [15, 9, 5, 3];

/** 水を押す（px/秒）。左右のゆれが主で、細かいうねりを少し混ぜる */
export const push = (w: Water, force: number) => {
  w.speeds[0] += force;
  w.speeds[1] += force * 0.45;
  w.speeds[2] -= force * 0.3;
  w.speeds[3] += force * 0.2;
};

/** 時間を dt 秒すすめる。まだ動いていれば true */
export function step(w: Water, dt: number): boolean {
  const n = Math.max(1, Math.ceil(dt / 0.008));
  const h = dt / n;
  for (let k = 0; k < n; k++) {
    w.speed += ((w.target - w.level) * 14 - w.speed * 6.4) * h;
    w.level += w.speed * h;
    for (let i = 0; i < 4; i++) {
      w.speeds[i] += (-w.waves[i] * RATE[i] ** 2 - 2 * CALM[i] * w.speeds[i]) * h;
      w.waves[i] = Math.max(-LIMIT[i], Math.min(LIMIT[i], w.waves[i] + w.speeds[i] * h));
    }
  }
  const stir = w.waves.reduce((a, v, i) => a + Math.abs(v) + Math.abs(w.speeds[i]) / RATE[i], 0);
  const move = Math.abs(w.target - w.level) + Math.abs(w.speed) * 0.2;
  w.phase += dt * Math.min(1.1, (stir + move) * 0.12);
  if (stir < 0.12 && move < 0.1) {
    w.level = w.target;
    w.speed = 0;
    w.waves = [0, 0, 0, 0];
    w.speeds = [0, 0, 0, 0];
    return false;
  }
  return true;
}
