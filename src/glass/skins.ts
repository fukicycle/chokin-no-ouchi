// 部品のガラス。形ごとに一度だけ描いて絵にし、CSS の border-image で伸ばして使う（src/glass.css）。
// 角と縁（影・集光模様を含む）はそのまま、まんなかだけが伸びるので、幅の違うボタンでも同じ厚みのガラスに見える。
// 描くのはアプリを開いたときとテーマが変わったときだけで、そのあとは普通の画像なので、重くならない。
//
// 名前 --g-{name}。押した形は --g-{name}-on（地に近づき、影が縮んで、集まる光が強くなる）。
// 絵はいつも3倍の細かさ。CSS の切り分け（slice）は「はみ出し＋縁」×3
import { absorb, glassRenderer, shine, type Piece, type Rgb, type Room } from "./renderer";
import { room, watchRoom } from "./room";

const FINE = 3;

type Skin = Piece & { on?: Partial<Piece> };

/** 主ボタンの色ガラス。白い文字が読める濃さまで厚くする */
const gem = ({ water, dark }: Room): { tint: Rgb; body: Rgb } =>
  dark
    ? { tint: absorb(water, 2.1), body: shine(water, 0.19) }
    : { tint: absorb(water, 2).map((v) => v + 1.3) as Rgb, body: shine(water, 0.05) };

const skins = (r: Room): Record<string, Skin> => ({
  // 四角いボタン・テンキー
  tile: {
    w: 76,
    h: 56,
    margin: 24,
    radius: 16,
    bevel: 10,
    thick: 9,
    pillow: 1,
    base: 3,
    gap: 6,
    on: { gap: 0.5, thick: 6 },
  },
  // 丸い札（カテゴリー）高さ 40
  pill: {
    w: 64,
    h: 40,
    margin: 20,
    radius: 20,
    bevel: 13,
    thick: 9,
    base: 2,
    gap: 5,
    on: { gap: 0.5, thick: 6 },
  },
  // 丸いボタン 44
  drop: {
    w: 44,
    h: 44,
    margin: 20,
    radius: 22,
    bevel: 18,
    thick: 12,
    pillow: 1,
    base: 2,
    gap: 6,
    on: { gap: 0.5, thick: 8 },
  },
  // 主ボタン：水と同じ色のガラス。丸（高さ 56）と四角
  gem: {
    w: 80,
    h: 56,
    margin: 28,
    radius: 28,
    bevel: 19,
    thick: 15,
    pillow: 1,
    base: 4,
    gap: 9,
    ...gem(r),
    on: { gap: 1, thick: 11 },
  },
  gemtile: {
    w: 76,
    h: 56,
    margin: 24,
    radius: 16,
    bevel: 11,
    thick: 10,
    pillow: 1,
    base: 5,
    gap: 6,
    ...gem(r),
    on: { gap: 1, thick: 9.5 },
  },
  // 選んでいるタブの上の、しずくのようなレンズ
  bead: { w: 76, h: 56, margin: 16, radius: 28, bevel: 24, thick: 12, pillow: 1.5, base: 1, gap: 2 },
  // タブバー（高さ 64）
  bar: { w: 120, h: 64, margin: 28, radius: 32, bevel: 9, thick: 6, base: 1, gap: 5 },
  // 板：カード・シート・ダイアログ
  plate: { w: 160, h: 150, margin: 28, radius: 26, bevel: 11, thick: 9, base: 4, gap: 8 },
  // 暦の升
  cell: {
    w: 46,
    h: 46,
    margin: 10,
    radius: 12,
    bevel: 7,
    thick: 5.5,
    base: 1.5,
    gap: 2,
    on: { gap: 0.3, thick: 8, bevel: 10 },
  },
  // 横に寝かせたガラスの管（高さ 16）
  tube: { w: 60, h: 16, margin: 10, radius: 8, bevel: 8, thick: 6, base: 1, gap: 2 },
});

/** 最初の絵がそろって画面が出たとき。器の水は、ここから満ち始める（見えないうちに満ちてしまわないように） */
let show = () => {};
export const glassShown = new Promise<void>((done) => {
  show = () => {
    delete document.documentElement.dataset.glassWait;
    done();
  };
});

let made: string[] = [];
let turn = 0;

async function bake() {
  const mine = ++turn;
  const gl = glassRenderer();
  const root = document.documentElement;
  if (!gl) return;
  const r = room();
  const vars: [string, string][] = [];
  const draw = async (name: string, piece: Piece) => {
    const src = gl.piece(piece, r, FINE);
    // 使い回しの板はすぐ次の絵で上書きされるので、写してから画像にする
    const copy = document.createElement("canvas");
    copy.width = src.width;
    copy.height = src.height;
    copy.getContext("2d")!.drawImage(src, 0, 0);
    const blob = await new Promise<Blob | null>((done) => copy.toBlob(done));
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => undefined);
    vars.push([`--g-${name}`, url]);
  };
  for (const [name, { on, ...piece }] of Object.entries(skins(r))) {
    await draw(name, piece);
    if (on) await draw(`${name}-on`, { ...piece, ...on });
    if (mine !== turn) {
      vars.forEach(([, url]) => URL.revokeObjectURL(url));
      return;
    }
  }
  // 全部そろってから一度に替える
  for (const [k, url] of vars) root.style.setProperty(k, `url("${url}")`);
  root.dataset.glass = "on";
  show();
  const old = made;
  made = vars.map(([, url]) => url);
  setTimeout(() => old.forEach((url) => URL.revokeObjectURL(url)), 2000);
}

export function startGlass() {
  let dark = room().dark;
  if (!glassRenderer()) return;
  // 最初の絵がそろうまで画面を出さない（ガラスでない見た目が一瞬見えないように）。長く待たせることはしない
  document.documentElement.dataset.glassWait = "";
  setTimeout(show, 900);
  void bake().catch(show);
  watchRoom(() => {
    if (room().dark === dark) return;
    dark = room().dark;
    void bake();
  });
}
