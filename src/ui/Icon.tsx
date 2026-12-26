// アイコン。どれも透明なガラスでできている（形と光は、デザインテンプレート「fukicycle ガラス」と同じ）。
// 光の通り方は先に計算して、3枚の濃淡に焼いてある：ガラスの色（pool）・縁（edge）・映った光（lit）。
// 3枚とも、下の ORDER の順に横へ並べた1枚の絵で、色は CSS の --icon-* で塗る（src/ui/icon.css）。
// ふだんは無色、選択中・有効なときは glass を付けて水色にする。
import type { CSSProperties } from "react";
import "./icon.css";

/** 絵の中の並び順。増やすときは、絵を焼き直して最後に足す */
const ORDER = [
  "home",
  "calendar",
  "chart",
  "settings",
  "back",
  "forward",
  "notify",
  "close",
  "copy",
  "add",
  "edit",
  "delete",
  "camera",
  "image",
  "external",
  "check",
  "error",
  "theme-auto",
  "sun",
  "moon",
  "sakura",
  "backspace",
] as const;

export type IconName = (typeof ORDER)[number];

type Props = {
  name: IconName;
  glass?: boolean;
  size?: "sm" | "md";
  className?: string;
};

export function Icon({ name, glass = false, size = "md", className }: Props) {
  const cls = [
    "fk-icon",
    "icon",
    glass ? "icon--tint" : "",
    size === "sm" ? "fk-icon--sm" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");
  const at = { "--at": ORDER.indexOf(name) / (ORDER.length - 1) } as CSSProperties;
  return (
    <span className={cls} style={at} aria-hidden="true">
      <i className="icon-pool" />
      <i className="icon-edge" />
      <i className="icon-lit" />
    </span>
  );
}
