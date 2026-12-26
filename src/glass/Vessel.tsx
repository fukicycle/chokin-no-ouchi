// ガラスの器。限度が器の大きさ、残っているお金が水。
//
// - 水の高さ：fill（0〜1）。1 が「いっぱい」の目盛り（器の縁より少し下）
// - 画面を開いたときに水が満ち、使ったお金を記録すると、その分だけ減ってゆれる
// - 触ると、その向きに水がゆれる（指を離せば数秒で静まる）
// - 描き方：重い光の計算は、空の器と、水で満たした器の2枚の絵を最初に描くときだけ。
//   動かすのは「満たした器の絵を、どの高さと傾きで切って見せるか」だけで、CSS の transform に任せる。
//   （v3.4.0 は毎コマ光を計算し直していて、iPhone でカクついた。毎コマ描く作りには戻さない）
// - 光の計算ができない端末では、CSS だけの器になる（.vessel-plain）
import { useEffect, useRef, useState, type ReactNode } from "react";
import { glassRenderer, type Piece } from "./renderer";
import { room, watchRoom } from "./room";
import { glassShown } from "./skins";
import { FRAME, settle, stillWater, type Water } from "./water";

/** ガラスの厚みと、いっぱいの目盛りの上のすき間。glass.css の --wall・--brim と同じ値 */
const WALL = 16;
const BRIM = 28;
const MARGIN = 40;

export function Vessel({
  fill,
  className,
  label,
  children,
}: {
  /** null は、まだ届いていない */
  fill: number | null;
  className?: string;
  label: string;
  children: ReactNode;
}) {
  const box = useRef<HTMLElement>(null);
  const empty = useRef<HTMLCanvasElement>(null);
  const full = useRef<HTMLCanvasElement>(null);
  const sea = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const [plain] = useState(() => !glassRenderer());
  const pour = useRef<((fill: number) => void) | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el || plain) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    let share: number | null = null;
    let shown = false;
    let gone = false;
    let size = "";
    let playing: Animation[] = [];
    let frames: Water[] = [stillWater(0)];
    let started = 0;

    const height = () => (share ?? 0) * (el.offsetHeight - WALL * 2 - BRIM);
    /** いまの水の様子（動いている途中なら、その途中） */
    const now = () => {
      const i = Math.floor((performance.now() - started) / 1000 / FRAME);
      return frames[Math.max(0, Math.min(frames.length - 1, i))];
    };

    // 水面より下だけが見える窓を動かし、中の絵は同じだけ逆に動かして、器に止まって見せる
    const play = (from: Water) => {
      const inside = el.offsetHeight - WALL * 2;
      const half = (el.offsetWidth - WALL * 2) / 2;
      frames = calm.matches ? [stillWater(height())] : settle(from, height());
      started = performance.now();
      const at = (w: Water) => {
        // 空のときは、水面を底より下へ
        const y = (inside - w.level + (w.level < 0.5 ? 14 : 0)).toFixed(2);
        const turn = ((-Math.atan(w.tilt / half) * 180) / Math.PI).toFixed(3);
        return {
          move: `translateY(${y}px) rotate(${turn}deg)`,
          back: `rotate(${-turn}deg) translateY(${-y}px)`,
        };
      };
      const steps = frames.map(at);
      const last = steps[steps.length - 1];
      playing.forEach((a) => a.cancel());
      playing = [];
      for (const [part, key] of [
        [sea.current, "move"],
        [surface.current, "move"],
        [inner.current, "back"],
      ] as const) {
        if (!part) continue;
        part.style.transform = last[key];
        if (steps.length < 2) continue;
        playing.push(
          part.animate(
            steps.map((s) => ({ transform: s[key] })),
            { duration: (steps.length - 1) * FRAME * 1000 },
          ),
        );
      }
      // 3つが同じコマで動くように、始まりをそろえる
      const t = document.timeline.currentTime;
      if (t !== null) playing.forEach((a) => (a.startTime = t));
    };
    const push = (force: number) => {
      const w = now();
      play({ ...w, swing: w.swing + force });
    };

    /** 器の絵を描く。大きさか昼夜が変わったときだけ */
    const bake = () => {
      const gl = glassRenderer();
      const W = el.offsetWidth;
      const H = el.offsetHeight;
      if (!gl || W === 0) return;
      const r = room();
      const next = `${W}x${H}:${JSON.stringify(r)}`;
      if (next === size) return;
      size = next;
      const at = el.getBoundingClientRect();
      const scrolled = el.closest(".fk-scroll")?.scrollTop ?? 0;
      const scale = Math.min(devicePixelRatio || 1, 3);
      const draw = (c: HTMLCanvasElement, wet: boolean) => {
        const piece: Piece = {
          w: W,
          h: H,
          margin: MARGIN,
          radius: 40,
          bevel: 17,
          thick: 17,
          pillow: 2,
          base: 7,
          gap: 12,
          // 奥の景色は、いちばん上までスクロールしたときの場所で描く
          at: [at.left + W / 2, at.top + scrolled + H / 2],
          vessel: {
            inset: WALL,
            depth: 26,
            level: wet ? H / 2 - WALL - height() : H / 2 - WALL + 14,
            full: wet,
            sigma: r.dark ? [1.5, 0.35, 0.36] : [1.35, 0.26, 0.24],
          },
        };
        const src = gl.piece(piece, r, scale);
        c.width = src.width;
        c.height = src.height;
        c.getContext("2d")!.drawImage(src, 0, 0);
      };
      if (empty.current) draw(empty.current, false);
      if (full.current && sea.current) {
        draw(full.current, true);
        // 水の窓は器より広いので、その左端から器の左端までずらす
        const c = full.current.style;
        c.width = `${W + MARGIN * 2}px`;
        c.height = `${H + MARGIN * 2}px`;
        c.left = `${-WALL - MARGIN - sea.current.offsetLeft}px`;
        c.top = `${-WALL - MARGIN}px`;
      }
    };
    const refresh = () => {
      if (!shown || share === null) return;
      const before = size;
      bake();
      if (size !== before) play(before ? stillWater(height()) : { ...stillWater(0), swing: 34 });
    };

    pour.current = (next) => {
      const before = height();
      const first = share === null;
      share = Math.max(0, Math.min(1, next));
      if (first) refresh();
      else if (shown && size) {
        const w = now();
        const force = Math.max(-70, Math.min(70, (height() - before) * 3));
        play({ ...w, swing: w.swing + force });
      }
    };
    void glassShown.then(() => {
      if (gone) return;
      shown = true;
      refresh();
    });
    const resize = new ResizeObserver(refresh);
    resize.observe(el);
    const unwatch = watchRoom(refresh);

    let x: number | null = null;
    let last = 0;
    const down = (e: PointerEvent) => {
      x = e.clientX;
      last = performance.now();
      if (calm.matches || !size) return;
      const at = el.getBoundingClientRect();
      push(e.clientX < at.left + at.width / 2 ? 28 : -28);
    };
    const move = (e: PointerEvent) => {
      // 指の動きは細かく届くので、まとめてから伝える
      if (x === null || calm.matches || !size || performance.now() - last < 50) return;
      push((e.clientX - x) * 1.2);
      x = e.clientX;
      last = performance.now();
    };
    const up = () => (x = null);
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      gone = true;
      playing.forEach((a) => a.cancel());
      resize.disconnect();
      unwatch();
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      pour.current = null;
    };
  }, [plain]);

  useEffect(() => {
    if (fill !== null) pour.current?.(fill);
  }, [fill]);

  return (
    <section ref={box} className={className ? `vessel ${className}` : "vessel"} aria-label={label}>
      {plain ? (
        <span
          className="vessel-plain"
          style={{ "--fill": fill ?? 0 } as React.CSSProperties}
          aria-hidden="true"
        />
      ) : (
        <>
          <canvas ref={empty} className="vessel-glass" aria-hidden="true" />
          <div className="vessel-water" aria-hidden="true">
            <div ref={sea} className="vessel-sea">
              <div ref={inner} className="vessel-full">
                <canvas ref={full} />
              </div>
            </div>
            <div ref={surface} className="vessel-surface" />
          </div>
        </>
      )}
      <div className="vessel-in">{children}</div>
    </section>
  );
}
