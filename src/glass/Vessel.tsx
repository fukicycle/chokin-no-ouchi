// ガラスの器。限度が器の大きさ、残っているお金が水。
//
// - 水の高さ：fill（0〜1）。1 が「いっぱい」の目盛り（器の縁より少し下）
// - 画面を開いたときに水が満ち、使ったお金を記録すると、その分だけ減ってゆれる
// - 触ると、その向きに水がゆれる（指を離せば数秒で静まる）。止まっている間は何も計算しない
// - 光の計算ができない端末では、CSS だけの器になる（.vessel-plain）
import { useEffect, useRef, useState, type ReactNode } from "react";
import { glassRenderer, type Piece } from "./renderer";
import { room, watchRoom } from "./room";
import { glassShown } from "./skins";
import { push, step, stillWater } from "./water";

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
  const canvas = useRef<HTMLCanvasElement>(null);
  const [plain] = useState(() => !glassRenderer());
  const pour = useRef<((fill: number) => void) | null>(null);

  useEffect(() => {
    const el = box.current;
    const c = canvas.current;
    if (!el || !c || plain) return;
    const ctx = c.getContext("2d")!;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const w = stillWater(0);
    let share = 0;
    let first = true;
    let shown = false;
    let frame = 0;
    let last = 0;
    let quickUntil = 0;
    // 1コマにかかった時間のならし。描くのが追いつかない端末では、動いている間だけ粗くする
    let pace = 1 / 60;

    const draw = (moving: boolean) => {
      const gl = glassRenderer();
      const W = el.offsetWidth;
      const H = el.offsetHeight;
      if (!gl || W === 0) return;
      const at = el.getBoundingClientRect();
      const r = room();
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
        at: [at.left + W / 2, at.top + H / 2],
        vessel: {
          inset: WALL,
          depth: 26,
          // 空のときは、水面を底より下へ
          level: H / 2 - WALL - w.level + (w.level < 0.5 ? 14 : 0),
          waves: w.waves,
          phase: w.phase,
          sigma: r.dark ? [1.5, 0.35, 0.36] : [1.35, 0.26, 0.24],
        },
      };
      const scale = Math.min(devicePixelRatio || 1, moving ? (pace > 0.026 ? 1.2 : 2) : 3);
      const src = gl.piece(piece, r, scale, moving);
      if (c.width !== src.width || c.height !== src.height) {
        c.width = src.width;
        c.height = src.height;
      } else ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(src, 0, 0);
    };
    const loop = (t: number) => {
      const dt = Math.min(0.04, last ? (t - last) / 1000 : 1 / 60);
      if (last) pace += (Math.min(0.1, (t - last) / 1000) - pace) * 0.15;
      last = t;
      const moving = step(w, dt);
      // スクロールの間も粗く描き、止まってから細かく描く
      const busy = moving || t < quickUntil;
      draw(busy);
      frame = busy ? requestAnimationFrame(loop) : 0;
    };
    const wake = () => {
      if (frame || !shown) return;
      last = 0;
      frame = requestAnimationFrame(loop);
    };
    const height = () => share * (el.offsetHeight - WALL * 2 - BRIM);

    pour.current = (next) => {
      const from = w.target;
      share = Math.max(0, Math.min(1, next));
      w.target = height();
      if (calm.matches) w.level = w.target;
      else push(w, first ? 46 : Math.max(-90, Math.min(90, (w.target - from) * 5)));
      first = false;
      wake();
    };

    const resize = new ResizeObserver(() => {
      w.target = height();
      w.level = first ? w.level : w.target;
      wake();
    });
    resize.observe(el);
    const unwatch = watchRoom(wake);
    // スクロールすると奥の景色がずれるので、描き直す
    const scroller = el.closest(".fk-scroll");
    const scrolled = () => {
      quickUntil = performance.now() + 140;
      wake();
    };
    scroller?.addEventListener("scroll", scrolled, { passive: true });

    let x: number | null = null;
    const down = (e: PointerEvent) => {
      x = e.clientX;
      if (calm.matches) return;
      const at = el.getBoundingClientRect();
      push(w, e.clientX < at.left + at.width / 2 ? -26 : 26);
      wake();
    };
    const move = (e: PointerEvent) => {
      if (x === null || calm.matches) return;
      push(w, (x - e.clientX) * 1.6);
      x = e.clientX;
      wake();
    };
    const up = () => (x = null);
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    let gone = false;
    void glassShown.then(() => {
      if (gone) return;
      shown = true;
      wake();
    });
    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      unwatch();
      scroller?.removeEventListener("scroll", scrolled);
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
        <canvas ref={canvas} className="vessel-glass" aria-hidden="true" />
      )}
      <div className="vessel-in">{children}</div>
    </section>
  );
}
