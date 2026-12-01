// ═══════════════════════════════════════════════════════════════
//  キャラクター「スタッピー」の画像（このフォルダーの images/ にある）
//    import { IMAGES } from "../object/character/images.js";   →   <img src={IMAGES.main}>
//  new URL(…, import.meta.url) と書くと、開発中もアプリにしたあとも、正しい場所を指してくれます
//  ※ スタート画面（start-end/loading-screen.html）だけは HTML に直接
//     "/src/system/object/character/images/stabee_pose_jump.png" と書いています（プログラムより先に出すため）
// ═══════════════════════════════════════════════════════════════
export const IMAGES = {
  /** ふつうの立ち姿（本を持って手をふる） */
  main: new URL("./images/stabee_main.png", import.meta.url).href,
  /** うれしくて跳ねている姿（目はにっこり） */
  jump: new URL("./images/stabee_pose_jump.png", import.meta.url).href,
};

/** 絵を部品に分けたもの（頭・羽・足・マントなどを 別々に動かすため。character.js が重ねて使う）
 *  どの部品も もとの絵と同じ大きさ（256×273）の とうめいな画像で、重ねると もとの絵になります
 *  うしろから順に：マント → 羽 → 体 → 足 → 頭（＋ ふさ・ほっぺ）→ えり
 *    body   … 体（おなか。ほかの部品を ぬいたもの）。大きさは この絵で決まる
 *    head   … 頭（帽子・顔。もとの にっこり目）。tassel … 帽子のふさ（頭といっしょに動く）
 *    collar … えり（星と金のふち）。頭の つけねを かくす
 *    wingL / wingR … 左の羽 ／ 右の羽　capeL / capeR … マントの左 ／ 右　footL … 下の足　footR … 上げている足
 *    origin … 回す中心（つけね。画像の大きさに対する %）
 *  ※ 部品は 少し回しても すき間が見えないように、うしろに かくれる所を 色で のばしてあります
 *  ※ 部品がない絵（main など）は、これまでどおり 1 まいの絵で動きます
 *  ※ 部品は mesh.js が 重ねて「曲げて」かきます（origin は WebGL が 使えないときの 回す中心） */
export const PARTS = {
  jump: {
    body: new URL("./images/stabee_jump_body.png", import.meta.url).href,
    head: { src: new URL("./images/stabee_jump_head.png", import.meta.url).href, origin: "50% 54%" },
    tassel: { src: new URL("./images/stabee_jump_tassel.png", import.meta.url).href, origin: "31.6% 8.8%" },
    collar: { src: new URL("./images/stabee_jump_collar.png", import.meta.url).href, origin: "50% 55%" },
    wingL: { src: new URL("./images/stabee_jump_wing_l.png", import.meta.url).href, origin: "26.6% 60.4%" },
    wingR: { src: new URL("./images/stabee_jump_wing_r.png", import.meta.url).href, origin: "69.5% 62.3%" },
    capeL: { src: new URL("./images/stabee_jump_cape_l.png", import.meta.url).href, origin: "24.2% 68.9%" },
    capeR: { src: new URL("./images/stabee_jump_cape_r.png", import.meta.url).href, origin: "66.4% 75.1%" },
    footL: { src: new URL("./images/stabee_jump_foot_l.png", import.meta.url).href, origin: "39.1% 88.6%" },
    footR: { src: new URL("./images/stabee_jump_foot_r.png", import.meta.url).href, origin: "56.6% 76.2%" },
  },
};
