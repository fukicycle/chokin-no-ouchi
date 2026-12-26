// 画面の地。昼は窓から差す光と葉の影、夜は遠い街の灯。ガラスは、曲げて見せる景色があって初めてガラスに見える。
// 一度描いたら動かない（画面の大きさとテーマが変わったときだけ描き直す）。
import { useEffect, useRef } from "react";
import { glassRenderer } from "./renderer";
import { useRoom } from "./room";

export function Scene() {
  const ref = useRef<HTMLCanvasElement>(null);
  const r = useRoom();
  useEffect(() => {
    const gl = glassRenderer();
    const c = ref.current;
    if (!gl || !c) return;
    // ぼけた景色なので、細かさは等倍で足りる
    const scale = 1.5;
    const src = gl.ground(r, scale);
    c.width = src.width;
    c.height = src.height;
    c.getContext("2d")?.drawImage(src, 0, 0);
  }, [r]);
  return <canvas ref={ref} className="scene" aria-hidden="true" />;
}
