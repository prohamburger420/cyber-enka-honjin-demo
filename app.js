// サイバー演歌 本陣 — 提案デモ（2026-12-09 作り直し）
// データは data/*.json。「最近の動き」(ugoki.json) はこずえの番組 v2/news.py と同じ鍵
// {title, link, date, lane, source} で持つ → 片方で集めた情報を、もう片方でもそのまま読める。
"use strict";

// ---------- 全操作ログ（テストプレイは全部データ）----------
// ?debug を付けると右上に出る。localStorage に貯めるだけ（外へは送らない）。
const LOG_KEY = "honjin_log";
const params = new URLSearchParams(location.search);
const debug = params.has("debug");
const log = (type, detail = {}) => {
  const e = { t: new Date().toISOString(), type, ...detail };
  try {
    const a = JSON.parse(localStorage.getItem(LOG_KEY) || "[]");
    a.push(e);
    localStorage.setItem(LOG_KEY, JSON.stringify(a.slice(-2000)));
  } catch (_) { /* 保存できない環境でも画面は動かす */ }
  if (debug) renderLog();
};

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined) n.setAttribute(k, v);
  }
  for (const k of kids) if (k !== null && k !== undefined && k !== "") n.append(k);
  return n;
};
const getJSON = async (p) => {
  const r = await fetch(p, { cache: "no-store" });
  if (!r.ok) throw new Error(`${p}: ${r.status}`);
  return r.json();
};
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const cleanTitle = t => t.replace(/【MV】|\[MV\]|\s*#\S+/g, "").trim();
// 曲名の芯（チャットのリクエスト判定に使う）：「【MV】ネオンしぐれ CYBER ENKA…」→「ネオンしぐれ」
const titleKey = t => cleanTitle(t).split(/[\s/／]/)[0];

// ---------- 音：既定は切。押したら鳴る ----------
let soundOn = false, actx = null;
function noise(ms = 140, vol = 0.08) {
  if (!soundOn) return;
  actx = actx || new (window.AudioContext || window.webkitAudioContext)();
  const len = Math.floor(actx.sampleRate * ms / 1000);
  const buf = actx.createBuffer(1, len, actx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = actx.createBufferSource(), g = actx.createGain(), f = actx.createBiquadFilter();
  f.type = "bandpass"; f.frequency.value = 1800 + Math.random() * 1500;
  g.gain.value = vol; src.buffer = buf;
  src.connect(f).connect(g).connect(actx.destination); src.start();
}
function clunk() { // 8トラが落ちる・差さるガコン
  if (!soundOn) return;
  actx = actx || new (window.AudioContext || window.webkitAudioContext)();
  const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime;
  o.type = "square"; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + .18);
  g.gain.setValueAtTime(.18, t); g.gain.exponentialRampToValueAtTime(.001, t + .25);
  o.connect(g).connect(actx.destination); o.start(t); o.stop(t + .26);
}

let toastT;
function toast(msg, ms = 3200) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), ms);
}

// ---------- 8トラ（このサイトの「物」の単位）----------
// 煙色の殻・中で回るリール・ラベル（ジャケット画像）。button にも div にもなる。
function eight({ tag = "button", art, title, sub, color, key, onclick, cls = "" } = {}) {
  const n = el(tag, { class: `eight ${cls}${art ? "" : " noart"}`, type: tag === "button" ? "button" : null, "data-key": key || null, onclick: onclick || null,
    "aria-label": title || null },
    el("span", { class: "reel", "aria-hidden": "true" }),
    el("span", { class: "label" }, art ? el("img", { src: art, alt: "", loading: "lazy" }) : null,
      title ? el("b", {}, title) : null, sub ? el("i", {}, sub) : null));
  if (color) n.style.setProperty("--c", color);
  return n;
}
const NEON = ["#ff2d95", "#3ff3ff", "#ffd23f", "#ff3b1f", "#b06bff", "#7cff9b"];

// ---------- 祭馬町 こぶし銀座三丁目（後ろの3D商店街）----------
// 両側に店の正面、店ごとに袖看板、通りの上に提灯の電線。スクロールすると奥へ歩く（ずっと続く）。
// 店の名前は帝国とこぶし銀座の世界に出てくるもの＋ふつうの商店街の店だけ（実在の店は使わない）。
const TOWN = {
  W: 640, G: 170, S: 300, FW: 280,
  left: [["引火帝国", "電脳芸能"], ["ラーメン入魂", "入魂"], ["純喫茶", "喫茶"], ["ヤバ寿司", "寿司"], ["銭湯", "ゆ"], ["質", "質"], ["スナック", "酒場"], ["八トラ堂", "八トラ"]],
  right: [["こぶし銀座", "三丁目"], ["映写小屋", "映画"], ["魂直売所", "魂"], ["遊技場", "遊技"], ["やばさ商店", "やばさ"], ["カラオケ", "唄"], ["たばこ", "たばこ"], ["本陣", "本陣"]],
};
const townEls = []; let zcam = 0, pan = 0;
function buildTown() {
  const cam = $("#cam"), { W, G, S, FW } = TOWN, N = TOWN.left.length;
  const span = N * S * 2;
  const put = (node, x, y, z, rot = "") => { node._p = { x, y, z, rot }; cam.append(node); townEls.push(node); };
  const ground = el("div", { class: "ground" });
  ground.style.transform = `translate3d(${-W / 2}px,${G}px,600px) rotateX(-90deg)`;
  cam.append(ground);
  for (let k = 0; k < N * 2; k++) {
    const z = -k * S, i = k % N, h = 250 + ((k * 73) % 5) * 26;
    for (const side of ["L", "R"]) {
      const [name, sode] = TOWN[side === "L" ? "left" : "right"][(i + (side === "R" ? 3 : 0)) % N];
      const nc = NEON[(k + (side === "R" ? 2 : 0)) % NEON.length];
      const f = el("div", { class: `fac ${side}` },
        el("div", { class: "ban" }, name),
        k % 3 === 1 ? el("div", { class: "noren" }, el("i"), el("i"), el("i"), el("i")) : null,
        el("div", { class: "win" + (k % 4 === 3 ? " dark" : "") }));
      f.style.cssText = `width:${FW}px;height:${h}px;--nc:${nc}`;
      if (side === "L") put(f, -W / 2, G - h, z, "rotateY(90deg)");
      else put(f, W / 2, G - h, z - FW, "rotateY(-90deg)");
      const sd = el("div", { class: "sode" }, sode);
      sd.style.setProperty("--nc", nc);
      put(sd, side === "L" ? -W / 2 + 4 : W / 2 - 58, G - h + 30, z - 12);
    }
    if (k % 2 === 0) {
      const w = el("div", { class: "wire" }, ...Array.from({ length: 9 }, () => el("i")));
      put(w, -W / 2, G - 390, z - S / 2);
    }
  }
  const frame = () => {
    for (const n of townEls) {
      const p = n._p;
      const zz = ((p.z + zcam) % span + span) % span - (span - 420); // 手前を通り過ぎた店は奥に回る
      n.style.transform = `translate3d(${p.x}px,${p.y}px,${zz}px) ${p.rot}`;
    }
    cam.style.transform = `rotateY(${pan}deg)`;
  };
  let raf = 0;
  const req = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; frame(); }); };
  addEventListener("scroll", () => { zcam = scrollY * .75; req(); }, { passive: true });
  if (!reduced) addEventListener("pointermove", e => { pan = (e.clientX / innerWidth - .5) * 6; req(); }, { passive: true });
  frame();
}

// ---------- 放送局：8トラを差すと受信。チャット欄も一緒に受信 ----------
const LIVE_ID = "NWp7IpwRdek"; // 2026-12-02〜09 の朝番組ログで毎回つながっていた 24h 配信
$("#radioCart").addEventListener("click", () => {
  const deck = $("#deck");
  if (deck.classList.contains("on")) return;
  deck.classList.add("on"); clunk(); noise(260, .12);
  setTimeout(() => {
    $("#monitor").replaceChildren(el("iframe", {
      src: `https://www.youtube-nocookie.com/embed/${LIVE_ID}?autoplay=1&rel=0`,
      title: "CYBER ENKA BREAK DOWN RADIO 24", allow: "autoplay; encrypted-media; picture-in-picture", allowfullscreen: "",
    }));
    // YouTube のチャット欄の埋め込み。embed_domain に今のホスト名を渡さないと出ない
    $("#chatSlot").replaceChildren(el("iframe", {
      src: `https://www.youtube.com/live_chat?v=${LIVE_ID}&embed_domain=${location.hostname}`, title: "ライブチャット",
    }));
    $("#chat").hidden = false;
  }, 450);
  log("radio_tune");
});

// ---------- チャットで街が変わる ----------
// 本番：中継（番組のVPSか Actions）が YouTube のチャットを数秒おきに集めて JSON に書き出す
//   → ここが CHAT_URL を読みに行き、新しい書き込みごとに ingest() する。
//   形は番組側 v2/chat_collect.py の出力と同じ {author, text} ＋ kind（"super"=スパチャ）・amount。
// デモ：CHAT_URL が無いので、作り話のサンプル書き込みを流す（実在の視聴者の書き込みは使わない）。
//   「打ってみて」欄から自分で書いても同じ反応が起きる。
const CHAT_URL = null;
const SAMPLE = [
  { text: "おはようございます！" }, { text: "こぶし効いてる〜" }, { text: "8888888" },
  { text: "ネオンしぐれ流して！" }, { text: "祝 チャンネル登録1万人" }, { text: "提灯きれいやね" },
  { kind: "super", amount: 500, text: "いつも元気もらってます" }, { text: "こずえの声で起きた" },
  { text: "雷鳴江湖リクエスト" }, { text: "こぶし！こぶし！" }, { text: "👏👏👏" }, { text: "今日も街があったかい" },
];
const recent = [];   // 直近1分の書き込み時刻（街の明るさに使う）
const titleKeys = new Map(); // 曲名の芯 → 表示名
let heroVisible = true;
new IntersectionObserver(es => { heroVisible = es[0].isIntersecting; }).observe($("#f1008"));

function ingest(m, src = "sample") {
  const text = String(m.text || "").slice(0, 80);
  if (!text) return;
  // 1) デッキの電光に流す
  const led = $("#ledText"); led.textContent = (m.kind === "super" ? `【おひねり ¥${m.amount}】` : "") + text;
  led.style.animation = "none"; void led.offsetWidth; led.style.animation = "";
  // 2) 放送局が見えている間は、画面を書き込みが横切る
  if (heroVisible && !reduced) {
    const b = el("div", { class: "bubble" }, text);
    b.style.cssText = `left:100vw;top:${8 + Math.random() * 30}vh`;
    $("#fx").append(b); setTimeout(() => b.remove(), 5200);
  }
  // 3) 街のどこかの袖看板が一瞬明るくなる
  const sodes = townEls.filter(n => n.classList.contains("sode"));
  const s = sodes[Math.floor(Math.random() * sodes.length)];
  s?.classList.add("flash"); setTimeout(() => s?.classList.remove("flash"), 500);
  // 4) 書き込みが多いほど街が明るい（1分で12件を上限）
  const now = Date.now(); recent.push(now);
  while (recent.length && now - recent[0] > 60000) recent.shift();
  document.documentElement.style.setProperty("--heat", Math.min(1, recent.length / 12).toFixed(2));
  // 5) 言葉で起きること
  const fired = [];
  if (/こぶし|コブシ|拳/.test(text)) { fired.push("kobushi"); kobushi(); }
  if (/8{3,}|８{3,}|拍手|👏/.test(text)) { fired.push("hakushu"); hakushu(); }
  if (/祝|おめでと|🎉/.test(text)) { fired.push("hanabi"); for (let i = 0; i < 3; i++) setTimeout(hanabi, i * 350); }
  if (m.kind === "super" || /おひねり/.test(text)) { fired.push("ohineri"); ohineri(m.amount); }
  for (const [k, name] of titleKeys) if (text.includes(k)) {
    fired.push("request:" + k);
    document.querySelectorAll(`.eight[data-key="${CSS.escape(k)}"]`).forEach(e => { e.classList.remove("req"); void e.offsetWidth; e.classList.add("req"); });
    toast(`リクエスト：${name}　（棚と映写小屋の8トラが光っとる）`);
    break;
  }
  if (src !== "sample" || fired.length) log("chat", { src, text, fired });
}
function kobushi() {
  const t = $("#town"), h = $(".tate");
  t.classList.remove("kobushi"); void t.offsetWidth; t.classList.add("kobushi");
  h.classList.add("kobushi-on"); setTimeout(() => { t.classList.remove("kobushi"); h.classList.remove("kobushi-on"); }, 1100);
}
function hakushu() {
  $("#town").classList.add("lit"); document.body.classList.add("lit");
  setTimeout(() => { $("#town").classList.remove("lit"); document.body.classList.remove("lit"); }, 2600);
  if (reduced) return;
  const fx = $("#fx");
  for (let i = 0; i < 60; i++) {
    const k = el("i", { class: "kami" });
    k.style.cssText = `left:${Math.random() * 100}vw;background:${NEON[i % NEON.length]};--x:${(Math.random() - .5) * 200}px;--rot:${360 + Math.random() * 900}deg;--d:${2.2 + Math.random() * 1.6}s;animation-delay:${Math.random() * .5}s`;
    fx.append(k); setTimeout(() => k.remove(), 4500);
  }
}
function hanabi() {
  if (reduced) return;
  const h = el("div", { class: "hanabi" }), c = NEON[Math.floor(Math.random() * NEON.length)];
  h.style.cssText = `left:${15 + Math.random() * 70}vw;top:${10 + Math.random() * 30}vh`;
  for (let i = 0; i < 28; i++) {
    const d = el("i"); d.style.cssText = `--a:${i * 360 / 28}deg;--r:${80 + Math.random() * 60}px;--c:${c}`; h.append(d);
  }
  $("#fx").append(h); setTimeout(() => h.remove(), 1500);
}
function ohineri(amount) {
  toast(amount ? `おひねり ¥${amount} いただきました。おおきに！` : "おひねり、おおきに！");
  if (reduced) return;
  for (let i = 0; i < 8; i++) {
    const o = el("div", { class: "ohineri" }, "¥");
    o.style.cssText = `left:${30 + Math.random() * 40}vw;--x:${(Math.random() - .5) * 120}px;--rot:${(Math.random() - .5) * 400}deg;animation-delay:${i * .12}s`;
    $("#fx").append(o); setTimeout(() => o.remove(), 3500);
  }
  clunk();
}
function startChat() {
  if (CHAT_URL) { /* 本番：ここで CHAT_URL を数秒おきに読み、まだ見ていない id だけ ingest(m, "live") */ return; }
  let i = 0;
  const next = () => {
    if (!document.hidden) ingest(SAMPLE[i++ % SAMPLE.length], "sample");
    setTimeout(next, 3500 + Math.random() * 3000);
  };
  setTimeout(next, 2500);
}
$("#tryForm").addEventListener("submit", e => {
  e.preventDefault();
  const v = $("#tryIn").value.trim(); if (!v) return;
  ingest({ text: v }, "try"); $("#tryIn").value = "";
});

// ---------- 拡散札（バズの波と本陣をつなぐ）----------
// 外へ出す時は必ず本陣の「その場所」へ戻るリンクを付ける。戻ってきた人は ?from= で見分けて出迎える。
function shareURL(to) {
  const u = new URL(location.href);
  u.search = ""; u.hash = "";
  u.searchParams.set("from", "x"); u.searchParams.set("to", to);
  return u.toString();
}
function fuda(title, to) {
  return el("button", {
    class: "fuda", type: "button", title: "Xで広める（本陣へ戻るリンク付き）",
    onclick: e => {
      e.stopPropagation();
      const text = `${title}\n#サイバー演歌 #引火帝国`;
      log("share", { to });
      window.open(`https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(shareURL(to))}`, "_blank", "noopener");
    },
  }, "拡散札");
}

// ---------- 瓦版：番付＋8トラの棚 ----------
let theaterPlay = null;

// ---------- サイバー演歌番付（週間）----------
// data/ranking.json は ranking/rank.py が書く。所ごとの持ち点を山分けした合計で並ぶ。
// 所が「見本」のうちは、その旨を凡例にそのまま出す（実データと見本を混ぜて見せるので）。
const SRC = {
  youtube: ["YouTube 再生", "--yt", "回"], sns: ["SNS で話題にした人", "--sns", "人"], chat: ["チャットで曲名を出した人", "--chat", "人日"],
  sales: ["直売所で売れた", "--sales", "本"], plays: ["本陣での再生・カラオケ", "--plays", "回"],
};
const KANJI_N = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];
const rankName = i => ["横綱", "大関", "関脇", "小結"][i] || `前頭${KANJI_N[i - 4] || i - 3}`;
async function buildChart() {
  let r;
  try { r = await getJSON("data/ranking.json"); }
  catch (e) { $("#bzBoard").append(el("p", {}, "番付を読み込めなかった")); log("error", { where: "ranking", msg: e.message }); return; }
  $("#chartWeek").textContent = `週間${r.kind}　${r.period.replaceAll("-", "/")}`;
  Object.entries(SRC).forEach(([k, [name, v]]) => {
    const st = r.sources[k]?.status || "未接続";
    $("#chartLegend").append(el("li", { style: `--c:var(${v})`, title: r.sources[k]?.basis || r.sources[k]?.note || "" },
      el("i"), `${name} ${r.weights[k]}`, el("em", { class: st === "実データ" ? "real" : "" }, st)));
  });
  const top = r.entries.slice(0, 10), max = top[0]?.points || 1;
  const stack = e => Object.keys(SRC).map(k => el("i", { style: `--c:var(${SRC[k][1]});${"flex"}:${e.parts[k] || 0}` }));
  const show = (e, btn) => {
    $("#bzBoard").querySelectorAll(".bz").forEach(b => b.setAttribute("aria-pressed", b === btn));
    $("#bzDetail").replaceChildren(
      e.thumb ? el("img", { src: e.thumb, alt: "" }) : el("span"),
      el("div", {},
        el("div", { class: "bzd-title" }, `${rankName(e.rank - 1)}　${e.title}`, el("small", {}, e.artist)),
        el("div", { class: "bzd-bar" }, ...stack(e)),
        el("div", { class: "bzd-parts" }, el("span", {}, "合計 ", el("b", {}, e.points.toLocaleString()), " 点"),
          ...Object.keys(SRC).filter(k => k in e.parts).map(k => el("span", {}, `${SRC[k][0]} `, el("b", {}, `${Math.round(e.raw[k] ?? 0).toLocaleString()}${SRC[k][2]}`),
            ` → ${e.parts[k].toLocaleString()}点`)))));
  };
  top.forEach((e, i) => {
    const mv = e.prev == null ? "初" : e.prev > e.rank ? `↑${e.prev - e.rank}` : e.prev < e.rank ? `↓${e.rank - e.prev}` : "→";
    const b = el("button", { class: "bz" + (i < 3 ? " top3" : ""), type: "button", "aria-pressed": "false",
      "aria-label": `${e.rank}位 ${e.title} ${e.artist} ${e.points}点`, onclick: () => { show(e, b); log("chart_open", { id: e.id, rank: e.rank }); } },
      el("span", { class: "rk" }, rankName(i)), el("span", { class: "mv" }, mv),
      el("span", { class: "tt" }, e.key || e.title), el("span", { class: "ar" }, e.artist),
      el("span", { class: "mini" }, ...stack(e).reverse()), el("span", { class: "pt" }, Math.round(e.points).toLocaleString()));
    b.style.setProperty("--hot", (e.points / max).toFixed(2));
    b.querySelector(".mini").style.height = `${20 + 60 * e.points / max}px`;
    $("#bzBoard").append(b);
    if (i === 0) show(e, b);
  });
}
async function buildKawaraban() {
  let items = [];
  try { items = (await getJSON("data/ugoki.json")).items; }
  catch (e) { $("#rack").append(el("p", { class: "note" }, "瓦版を読み込めなかった：" + e.message)); log("error", { where: "ugoki", msg: e.message }); return []; }
  items.forEach(it => { const k = titleKey(it.title); if (k.length >= 3) titleKeys.set(k, cleanTitle(it.title)); });

  // 棚：斜めに並んだ8トラ。抜くと開く（MVは映写小屋で、それ以外はYouTubeで）
  items.slice(0, 14).forEach((it, i) => {
    const isMV = /【MV】|\[MV\]|^サイバー演歌MV/.test(it.title);
    const c = eight({ art: it.thumb, title: cleanTitle(it.title), sub: it.views ? `${it.views.toLocaleString()}回` : "公開中",
      color: NEON[i % NEON.length], key: titleKey(it.title),
      onclick: () => {
        log("open_video", { id: it.id, from: "rack", mv: isMV });
        if (isMV && theaterPlay) { $("#f1025").scrollIntoView({ behavior: reduced ? "auto" : "smooth" }); theaterPlay(it.id); }
        else window.open(it.link, "_blank", "noopener");
      } });
    $("#rack").append(el("div", { class: "slot", id: `v-${it.id}` }, c, fuda(it.title, `v-${it.id}`)));
  });
  return items;
}

// ---------- 映写小屋 ----------
// カラオケモード：歌入りの MV の映像はそのまま、音だけ「声を抜いた版」に差し替える。
// 声を抜くのはその場（リアルタイム）ではやらない。夜のバッチで AI 分離した音源を
// data/karaoke.json に登録しておき、あればここで切り替える。
//   tracks: { "<YouTube動画ID>": { "inst": "音源URL", "offset": 秒, "model": "使った分離モデル", "made": "作った日" } }
// 映像の再生位置に音源を合わせ続ける（0.5秒を超えたら飛ばす、それ未満は再生速度を±5%まで変えて詰める）。
let ytReady = null;
function loadYT() {
  ytReady = ytReady || new Promise(res => {
    window.onYouTubeIframeAPIReady = res;
    document.head.append(el("script", { src: "https://www.youtube.com/iframe_api" }));
  });
  return ytReady;
}
async function buildTheater(items) {
  let tracks = {};
  try { tracks = (await getJSON("data/karaoke.json")).tracks || {}; }
  catch (e) { log("error", { where: "karaoke", msg: e.message }); }
  const mv = items.filter(i => /【MV】|\[MV\]|^サイバー演歌MV/.test(i.title));
  const bill = $("#playbill"), btn = $("#karaokeBtn"), state = $("#karaokeState");
  const audio = new Audio(); audio.preload = "auto";
  let player = null, cur = null, karaoke = false, syncT = null;
  const carts = new Map();

  mv.forEach((it, i) => {
    const c = eight({ art: it.thumb, title: cleanTitle(it.title) + (tracks[it.id] ? " 🎤" : ""), color: NEON[i % NEON.length], key: titleKey(it.title),
      onclick: () => play(it) });
    carts.set(it.id, c); bill.append(c);
  });
  theaterPlay = id => { const it = mv.find(x => x.id === id); if (it) play(it); };

  function showState() {
    const t = cur && tracks[cur.id];
    btn.setAttribute("aria-pressed", karaoke);
    btn.classList.toggle("on", karaoke);
    state.textContent = !cur ? "" : t ? (karaoke ? "歌なしで上映中" : "この曲はカラオケ版あり")
      : "この曲のカラオケ版は準備中（夜のうちにAIで声を抜いて用意する）";
  }
  function sync() {
    if (!player || !karaoke || !audio.src) return;
    if (audio.readyState < 1 || audio.seeking) return;     // 読み込み前に位置を命令し続けると止まる（実測）
    const want = player.getCurrentTime() + (tracks[cur.id]?.offset || 0);
    const drift = audio.currentTime - want;
    if (Math.abs(drift) > 0.5) { audio.currentTime = want; audio.playbackRate = 1; }
    else audio.playbackRate = 1 - Math.max(-0.05, Math.min(0.05, drift * 0.5)); // 小さいずれは速さで詰める
    const playing = player.getPlayerState() === 1;
    if (playing && audio.paused) audio.play().catch(() => {});
    if (!playing && !audio.paused) audio.pause();
  }
  function apply() {
    const t = cur && tracks[cur.id];
    clearInterval(syncT);
    if (karaoke && t && player) {
      if (audio.src !== new URL(t.inst, location.href).href) audio.src = t.inst;
      player.mute(); sync(); syncT = setInterval(sync, 250);
    } else {
      audio.pause(); audio.playbackRate = 1; player?.unMute?.();
    }
    showState();
  }
  btn.addEventListener("click", () => {
    karaoke = !karaoke;
    const t = cur && tracks[cur.id];
    if (karaoke && cur && !t) toast("この曲のカラオケ版はまだ。夜のバッチで声を抜いたら、ここで切り替わるようになる。", 4200);
    log("karaoke", { on: karaoke, id: cur?.id, ready: !!t });
    noise(120); apply();
  });

  async function play(it) {
    carts.forEach((c, id) => { c.toggleAttribute("aria-current", id === it.id); c.classList.toggle("playing", id === it.id); });
    const s = $("#screen"); s.classList.add("open");
    cur = it; noise(180); clunk();
    log("play_mv", { id: it.id, karaoke });
    await loadYT();
    if (player) { player.loadVideoById(it.id); apply(); return; }
    s.append(el("div", { id: "ytSlot" }));
    player = new YT.Player("ytSlot", {
      host: "https://www.youtube-nocookie.com", videoId: it.id,
      playerVars: { autoplay: 1, rel: 0, playsinline: 1 },
      events: { onReady: () => apply(), onStateChange: () => karaoke && sync() },
    });
  }
  showState();
  if (debug) window.__karaoke = () => ({ id: cur?.id, karaoke, muted: player?.isMuted?.(), video: player?.getCurrentTime?.(), audio: audio.currentTime, audioPaused: audio.paused, src: audio.src, seeking: audio.seeking, ready: audio.readyState });
}

// ---------- 魂直売所（8トラの自販機）----------
let PRODUCERS = {};
const credit = it => (it.rights || []).map(r => PRODUCERS[r.producer]?.name || r.producer).join("・");
async function buildVending() {
  let items = [];
  try {
    PRODUCERS = Object.fromEntries((await getJSON("data/producers.json")).producers.map(p => [p.id, p]));
    items = (await getJSON("data/chokubai.json")).items;
  }
  catch (e) { $("#vmGlass").append(el("p", {}, "品書きを読み込めなかった")); log("error", { where: "chokubai", msg: e.message }); return; }
  items.forEach(it => { const k = titleKey(it.title); if (k.length >= 3 && !titleKeys.has(k)) titleKeys.set(k, it.title); });
  const glass = $("#vmGlass"), tray = $("#vmTray");
  let inTray = null;
  items.forEach((it, i) => {
    const btn = el("button", { type: "button", "aria-label": `${it.title} ¥${it.price}`, onclick: () => vend(it, btn, i) },
      el("span", {}, `¥${it.price.toLocaleString()}`), el("small", {}, it.kind === "album" ? "アルバム" : "シングル"));
    const itaku = (it.rights || []).some(r => PRODUCERS[r.producer]?.kind === "委託");
    glass.append(el("div", { class: "item", "data-kind": it.kind, "data-itaku": itaku ? "1" : "" }, eight({ tag: "div", art: it.art, title: it.art ? null : it.title, color: NEON[i % NEON.length], key: titleKey(it.title), onclick: () => vend(it, btn, i) }),
      el("span", { class: "nm" }, it.title, itaku ? el("span", { class: "itaku" }, `委託：${credit(it)}${it.sample ? "（見本）" : ""}`) : null), btn));
  });
  // 絞りこみ：すべて／アルバム／シングル／委託
  const tabs = [["すべて", () => true], ["アルバム", x => x.dataset.kind === "album"], ["シングル", x => x.dataset.kind === "single"], ["委託", x => !!x.dataset.itaku]];
  tabs.forEach(([name, f], k) => {
    const n = [...glass.children].filter(f).length;
    $("#vmTabs").append(el("button", { type: "button", "aria-pressed": String(k === 0), onclick: e => {
      $("#vmTabs").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b === e.currentTarget)));
      [...glass.children].forEach(x => { x.hidden = !f(x); });
      glass.scrollTop = 0; log("vm_filter", { tab: name });
    } }, name, el("small", {}, String(n))));
  });
  function vend(it, btn, i) {
    btn.classList.add("lit"); setTimeout(() => btn.classList.remove("lit"), 600);
    inTray = it; clunk();
    tray.replaceChildren(el("div", { class: "drop" }, eight({ tag: "div", art: it.art, color: NEON[i % NEON.length] })),
      el("span", { class: "tray-name" }, `${it.title}　取り出す→`));
    tray.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
    log("vend", { title: it.title });
  }
  tray.addEventListener("click", () => {
    if (!inTray) return;
    log("vend_take", { title: inTray.title });
    openBuy(inTray);
  });
}
// 自前で売る：試聴 → 買う → その場でダウンロード。外のストアへは飛ばさない。
function openBuy(it) {
  const wave = el("div", { class: "m-wave", "aria-hidden": "true" },
    ...Array.from({ length: 24 }, (_, i) => el("i", { style: `animation-delay:${(i % 6) * -.12}s` })));
  const cart = eight({ tag: "div", art: it.art, title: it.title });
  // 誰にいくら届くか（決済手数料を引いた後の、権利の持ち分 × 契約の割合）
  const rights = el("p", { class: "m-rights" }, "制作：" + (it.rights || []).map(r => {
    const p = PRODUCERS[r.producer]; if (!p) return r.producer;
    return p.kind === "本家" ? `${p.name}（${Math.round(r.share * 100)}%）` : `${p.name}（持ち分${Math.round(r.share * 100)}%・その${Math.round(p.contract.sales * 100)}%を制作者へ）`;
  }).join("／"));
  const listen = el("button", { type: "button", class: "ghost", onclick: () => {
    const on = wave.classList.toggle("on"); cart.classList.toggle("playing", on);
    listen.textContent = on ? "■ 止める" : "▶ 試聴 30秒";
    if (on) noise(120); log("preview", { title: it.title, on });
  } }, "▶ 試聴 30秒");
  const buy = el("button", { type: "button", onclick: () => {
    stampAgain("お買い上げ");
    $("#mBody").textContent = "おおきに。決済が済んだらすぐ、ここからダウンロードできる。";
    buy.replaceWith(el("span", { class: "m-dl" }, "⬇ MP3 / WAV（デモのため実ファイルなし）"));
    clunk(); log("buy", { title: it.title, price: it.price });
  } }, `買う ¥${it.price.toLocaleString()}`);
  openModal({
    stamp: "魂", title: it.title, body: it.kind === "album" ? "アルバム" : "シングル",
    extra: [cart, rights, el("div", { class: "m-price" }, `¥${it.price.toLocaleString()}`, el("small", {}, "（案）帝国民は先行・割引")),
      wave, el("div", { class: "m-row" }, listen, buy)],
    demo: "試聴と本体の音源は、本番で自前の置き場から配る。決済は Stripe。",
  });
}

// ---------- 入国管理局（月額・案）：吊るした木札 ----------
const PASSES = [
  { kind: "通行手形 壱", name: "町民", price: 480, perks: ["毎朝の番組アーカイブ", "帝国民だけの瓦版", "名前入り入国証"] },
  { kind: "通行手形 弐", name: "常連", price: 1200, perks: ["町民のぜんぶ", "新曲の先行配信", "おたよりを優先して読む"] },
  { kind: "通行手形 参", name: "旦那衆", price: 5000, perks: ["常連のぜんぶ", "提灯通りに屋号を吊るす", "こずえが番組で名前を呼ぶ"], top: true },
];
function buildPasses() {
  PASSES.forEach(p => {
    $("#passes").append(el("div", { class: "kifuda" + (p.top ? " top" : "") },
      el("span", { class: "p-kind" }, p.kind), el("h3", {}, p.name),
      el("div", { class: "price" }, `¥${p.price.toLocaleString()}`, el("small", {}, "／月（案）")),
      el("ul", {}, ...p.perks.map(x => el("li", {}, x))),
      el("button", { type: "button", onclick: () => openPass(p) }, "入国する")));
  });
}
function stampAgain(text) {
  const st = $("#stamp"); st.textContent = text;
  st.style.animation = "none"; void st.offsetWidth; st.style.animation = "";
}
function openModal({ stamp, title, body, extra = [], demo }) {
  stampAgain(stamp);
  $("#mTitle").textContent = title; $("#mBody").textContent = body;
  $("#mExtra").replaceChildren(...extra);
  $("#mDemo").textContent = demo;
  $("#modal").hidden = false; clunk();
}
function openPass(p) {
  // 本番はここで Stripe Checkout（月額の Price ID）へ遷移する。
  openModal({ stamp: "入国許可", title: `${p.name}（¥${p.price.toLocaleString()}／月）`, body: "帝国民として入国を許可する。",
    demo: "デモのため、ここで止まります。本番は Stripe の月額決済の画面に移ります。" });
  log("pass_open", { name: p.name });
}
$("#mClose").addEventListener("click", () => { $("#modal").hidden = true; log("modal_close"); });
$("#modal").addEventListener("click", e => { if (e.target.id === "modal") $("#modal").hidden = true; });

// ---------- 帳場（月ごとの分配帳）：ledger/ledger.py が書く data/ledger.json を大福帳で見せる ----------
async function buildLedger() {
  let L;
  try { L = await getJSON("data/ledger.json"); }
  catch (e) { $("#ledger").append(el("p", {}, "分配帳を読み込めなかった")); log("error", { where: "ledger", msg: e.message }); return; }
  const yen = n => `¥${n.toLocaleString()}`;
  const [y, m] = L.month.split("-");
  const r = L.rules;
  $("#ledger").append(
    el("div", { class: "df-head" }, el("h3", {}, `${y}年${+m}月の分配帳`), el("small", {}, "見本の数字（作り話）")),
    el("p", { class: "df-in" }, `入金 ${yen(L.income.total)}（直売 ${yen(L.income.sales_gross)} − 決済手数料 ${yen(L.income.pay_fee)}／会費 ${yen(L.income.membership)}／広告 ${yen(L.income.ads)}）　会費の${r.member_pool_rate * 100}%・広告の${r.ad_pool_rate * 100}%を番付の点で山分け`),
    el("table", {},
      el("thead", {}, el("tr", {}, ...["制作者", "契約", "売上の分", "会費の山", "広告の山", "合計", "払い方"].map(h => el("th", {}, h)))),
      el("tbody", {},
        ...L.producers.map(p => el("tr", {},
          el("td", {}, p.name, p.sample ? el("span", { class: "smp" }, "見本") : null),
          el("td", {}, `売上の${Math.round(p.contract.sales * 100)}%`), el("td", {}, yen(p.sales)), el("td", {}, yen(p.member)), el("td", {}, yen(p.ads)),
          el("td", { class: "tot" }, yen(p.total)), el("td", { class: "pay" }, p.payout))),
        el("tr", { class: "house" }, el("td", {}, "本陣（引火帝国）"), el("td", {}, "残り"), el("td", {}, yen(L.house.sales)), el("td", {}, yen(L.house.member)),
          el("td", {}, yen(L.house.ads)), el("td", { class: "tot" }, yen(L.house.total)), el("td", { class: "pay" }, "")))));
}

// ---------- 提灯通り（広告枠・案）----------
// 実在の出稿主は書かない。帝国の店と、こぶし銀座の世界の店と、空き枠だけ。
const LANTERNS = ["引火帝国", "やばさ商店", "ラーメン入魂", "ヤバ寿司", null, null, null];
function buildLanterns() {
  LANTERNS.forEach(n => $("#lanterns").append(el("div", { class: "lantern" + (n ? "" : " empty") },
    el("div", { class: "cord" }), el("div", { class: "body" }, el("span", {}, n || "空き提灯")))));
}

// ---------- 町内案内（下の帯）：店の名前を押すとその店へ。いまいる店が光る ----------
const secs = [...document.querySelectorAll(".sec[data-name]")];
const pctI = i => (i + .5) / secs.length * 100;
const scale = $("#dialScale"), needle = $("#needle");
let curSec = 0;
secs.forEach((s, i) => {
  scale.append(el("span", { class: "mark", style: `left:${pctI(i)}%`, onclick: () => go(i, "tap") },
    el("span", { class: "l" }, s.dataset.name), el("span", { class: "s" }, s.dataset.short)));
});
function setNeedle(i, by) {
  if (i === curSec && by !== "init") return;
  curSec = i;
  needle.style.left = `calc(${pctI(i)}% - 1px)`;
  $("#dialName").textContent = secs[i].dataset.name;
  scale.querySelectorAll(".mark").forEach((m, k) => m.classList.toggle("cur", k === i));
  if (by !== "init") { noise(); log("nav", { to: secs[i].dataset.name, by }); }
}
function go(i, by) {
  setNeedle(i, by);
  secs[i].scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
}
const io = new IntersectionObserver(es => {
  es.forEach(e => { if (e.isIntersecting) setNeedle(secs.indexOf(e.target), "scroll"); });
}, { rootMargin: "-45% 0px -50% 0px" });
secs.forEach(s => io.observe(s));
$("#snd").addEventListener("click", e => {
  soundOn = !soundOn; e.currentTarget.setAttribute("aria-pressed", soundOn); e.currentTarget.textContent = soundOn ? "音 入" : "音 切";
  noise(); log("sound", { on: soundOn });
});
setNeedle(0, "init");

// ---------- 外から戻ってきた人を出迎える ----------
function welcome() {
  const from = params.get("from"), to = params.get("to");
  log("arrive", { from: from || (document.referrer ? new URL(document.referrer).hostname : "direct"), to });
  if (!from) return;
  const names = { x: "X", yt: "YouTube", tt: "TikTok", note: "note" };
  const target = to && document.getElementById(to);
  toast(`${names[from] || from}から来たあなた、本陣へようこそ。${target ? "話題の場所へ案内するわね。" : ""}`, 4200);
  if (target) setTimeout(() => { target.scrollIntoView({ behavior: "smooth", block: "center" }); target.querySelector(".eight")?.classList.add("req"); }, 600);
}

// ---------- ログ表示（?debug）----------
function renderLog() {
  const p = $("#logpanel"); p.hidden = false;
  const a = JSON.parse(localStorage.getItem(LOG_KEY) || "[]");
  p.replaceChildren(
    el("button", { type: "button", onclick: () => { const b = new Blob([JSON.stringify(a, null, 1)], { type: "application/json" });
      el("a", { href: URL.createObjectURL(b), download: "honjin_log.json" }).click(); } }, "保存"),
    el("button", { type: "button", onclick: () => { localStorage.removeItem(LOG_KEY); renderLog(); } }, "消す"),
    el("div", {}, `${a.length}件`),
    ...a.slice(-40).reverse().map(e => el("div", {}, `${e.t.slice(11, 19)} ${e.type} ${JSON.stringify(Object.fromEntries(Object.entries(e).filter(([k]) => k !== "t" && k !== "type")))}`)));
}

// ---------- 筆文字の勢い：一字ずつ大きさと傾きを変える。頭の字を大きく ----------
document.querySelectorAll("[data-ink]").forEach(n => {
  const chars = [...n.textContent.trim()];
  n.setAttribute("aria-label", chars.join(""));
  n.textContent = "";
  chars.forEach((ch, i) => {
    const h = (ch.codePointAt(0) * 2654435761) >>> 0;          // 字ごとに決まる揺れ（毎回同じ）
    const c = el("span", { class: "fude-c", "aria-hidden": "true" }, ch);
    c.style.cssText = `--s:${i === 0 ? 1.16 : .9 + (h % 13) / 100};--r:${((h >> 4) % 9) - 4}deg;--dy:${((h >> 8) % 5) - 2}px`;
    n.append(c);
  });
});

// ---------- 組み立て ----------
document.addEventListener("click", e => { const a = e.target.closest("[data-log]"); if (a) log("open", { what: a.dataset.log }); });
(async () => {
  buildTown(); buildPasses(); buildLanterns(); buildChart(); buildLedger();
  const [items] = await Promise.all([buildKawaraban(), buildVending()]);
  await buildTheater(items);
  startChat();
  welcome();
  if (location.hash && !params.get("to")) document.querySelector(location.hash)?.scrollIntoView();
  if (debug) renderLog();
})();
