// 部屋の明るさ（昼・夜と、地の2色、画面の大きさ）。テーマや画面の大きさが変わったら知らせる。
import { useSyncExternalStore } from "react";
import type { Rgb, Room } from "./renderer";

const rgb = (hex: string): Rgb => {
  const n = parseInt(hex.trim().slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
const linear = (c: Rgb): Rgb => [c[0] ** 2.2, c[1] ** 2.2, c[2] ** 2.2];
const isDark = () => {
  const t = document.documentElement.dataset.theme;
  return t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
};
const read = (): Room => {
  const css = getComputedStyle(document.documentElement);
  return {
    g1: rgb(css.getPropertyValue("--fk-ground-1")),
    g2: rgb(css.getPropertyValue("--fk-ground-2")),
    dark: isDark(),
    water: linear(rgb(css.getPropertyValue("--app-glass"))),
    screen: [window.innerWidth, window.innerHeight],
  };
};

let now: Room | null = null;
let watching = false;
const listeners = new Set<() => void>();
const same = (a: Room, b: Room) => JSON.stringify(a) === JSON.stringify(b);
const refresh = () => {
  const next = read();
  if (now && same(now, next)) return;
  now = next;
  listeners.forEach((f) => f());
};

export const room = (): Room => (now ??= read());

export function watchRoom(f: () => void) {
  if (!watching) {
    watching = true;
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", refresh);
    window.addEventListener("resize", refresh);
    new MutationObserver(refresh).observe(document.documentElement, { attributeFilter: ["data-theme"] });
  }
  listeners.add(f);
  return () => void listeners.delete(f);
}

export const useRoom = () => useSyncExternalStore(watchRoom, room);
