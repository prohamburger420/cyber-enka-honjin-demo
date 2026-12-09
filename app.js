// サイバー演歌 本陣 — 提案デモ
// データは data/*.json。「最近の動き」(ugoki.json) はこずえの番組 v2/news.py と同じ鍵
// {title, link, date, lane, source} で持つ → 片方で集めた情報を、もう片方でもそのまま読める。
"use strict";

// ---------- 全操作ログ（テストプレイは全部データ）----------
// ?debug を付けると右上に出る。localStorage に貯めるだけ（外へは送らない）。
const LOG_KEY = "honjin_log";
const log = (type, detail = {}) => {
  const e = { t: new Date().toISOString(), type, ...detail };
  try {
    const a = JSON.parse(localStorage.getItem(LOG_KEY) || "[]");
    a.push(e);
    localStorage.setItem(LOG_KEY, JSON.stringify(a.slice(-2000)));
  } catch (_) { /* 保存できない環境でも画面は動かす */ }
  if (debug) renderLog();
};
const params = new URLSearchParams(location.search);
const debug = params.has("debug");

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined) n.setAttribute(k, v);
  }
  for (const k of kids) n.append(k);
  return n;
};
const getJSON = async (p) => {
  const r = await fetch(p, { cache: "no-store" });
  if (!r.ok) throw new Error(`${p}: ${r.status}`);
  return r.json();
};

// ---------- 音（ダイヤルのザッ）: 既定は切。押したら鳴る ----------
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
function clunk() { // 自販機のガコン
  if (!soundOn) return;
  actx = actx || new (window.AudioContext || window.webkitAudioContext)();
  const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime;
  o.type = "square"; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + .18);
  g.gain.setValueAtTime(.18, t); g.gain.exponentialRampToValueAtTime(.001, t + .25);
  o.connect(g).connect(actx.destination); o.start(t); o.stop(t + .26);
}

// ---------- トースト ----------
let toastT;
function toast(msg, ms = 3200) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), ms);
}

// ---------- 入口：ラジオ ----------
const LIVE_ID = "NWp7IpwRdek"; // 2026-12-02〜09 の朝番組ログで毎回つながっていた 24h 配信
$("#tuneBtn").addEventListener("click", () => {
  noise(260, .12);
  $("#radioScreen").replaceChildren(el("iframe", {
    src: `https://www.youtube-nocookie.com/embed/${LIVE_ID}?autoplay=1&rel=0`,
    title: "CYBER ENKA BREAK DOWN RADIO 24",
    allow: "autoplay; encrypted-media; picture-in-picture", allowfullscreen: "",
  }));
  $("#onair").classList.add("on");
  log("radio_tune");
});
// 本陣の字に時々グリッチ
setInterval(() => {
  const h = $(".tate"); h.classList.add("glitch");
  setTimeout(() => h.classList.remove("glitch"), 120 + Math.random() * 160);
}, 3800);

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
    onclick: () => {
      const text = `${title}\n#サイバー演歌 #引火帝国`;
      const x = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(shareURL(to))}`;
      log("share", { to });
      window.open(x, "_blank", "noopener");
    },
  }, "拡散札");
}

// ---------- 瓦版（最近の動き）＋ 街の熱 ----------
async function buildKawaraban() {
  let items = [];
  try { items = (await getJSON("data/ugoki.json")).items; }
  catch (e) { $("#feed").append(el("p", { class: "note" }, "瓦版を読み込めなかった：" + e.message)); log("error", { where: "ugoki", msg: e.message }); return []; }

  // 熱：再生数の上位5本（数字が取れたものだけ）
  const hot = items.filter(i => i.views).sort((a, b) => b.views - a.views).slice(0, 5);
  const max = hot[0]?.views || 1;
  const heat = $("#heat");
  hot.forEach((it, i) => {
    const bar = el("i");
    heat.append(el("li", {}, el("span", { class: "rank" }, String(i + 1)),
      el("div", { class: "bar" }, bar, el("span", {}, `${it.title.replace(/#\S+/g, "").trim()}　${it.views.toLocaleString()}回`))));
    requestAnimationFrame(() => setTimeout(() => (bar.style.width = (it.views / max * 100) + "%"), 200 + i * 120));
  });

  const feed = $("#feed");
  items.slice(0, 9).forEach(it => {
    feed.append(el("article", { class: "card", id: `v-${it.id}` },
      el("a", { href: it.link, target: "_blank", rel: "noopener", onclick: () => log("open_video", { id: it.id, from: "kawaraban" }) },
        el("img", { class: "thumb", src: it.thumb, alt: "", loading: "lazy" })),
      el("div", { class: "body" },
        el("span", { class: "src" }, `${it.source}${it.date ? "・" + it.date : ""}`),
        el("h3", {}, it.title.replace(/\s*#\S+/g, "")),
        el("div", { class: "row" }, el("span", { class: "views" }, it.views ? `${it.views.toLocaleString()}回` : "公開中"), fuda(it.title, `v-${it.id}`)))));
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

  mv.forEach((it, i) => {
    const b = el("button", { type: "button", onclick: () => play(it, b) },
      el("span", { class: "no" }, String(i + 1).padStart(2, "0")),
      el("span", {}, it.title.replace(/【MV】|\[MV\]|\s*#\S+/g, "").trim(),
        tracks[it.id] ? el("em", { class: "k-ok" }, " 🎤") : ""));
    bill.append(el("li", {}, b));
  });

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

  async function play(it, b) {
    bill.querySelectorAll("button").forEach(x => x.removeAttribute("aria-current"));
    b.setAttribute("aria-current", "true");
    const s = $("#screen"); s.classList.add("open");
    cur = it; noise(180);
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
  if (debug) window.__karaoke = () => ({ id: cur?.id, karaoke, muted: player?.isMuted?.(), video: player?.getCurrentTime?.(), audio: audio.currentTime, audioPaused: audio.paused, src: audio.src, seeking: audio.seeking, ready: audio.readyState, seekable: audio.seekable.length ? [audio.seekable.start(0), audio.seekable.end(0)] : [] });
}

// ---------- 魂直売所（自販機）----------
async function buildVending() {
  let items = [];
  try { items = (await getJSON("data/chokubai.json")).items; }
  catch (e) { $("#vmGlass").append(el("p", {}, "品書きを読み込めなかった")); log("error", { where: "chokubai", msg: e.message }); return; }
  const glass = $("#vmGlass"), tray = $("#vmTray");
  let inTray = null;
  items.forEach((it, i) => {
    const btn = el("button", { type: "button", onclick: () => vend(it, btn) }, `¥${it.price.toLocaleString()}`);
    glass.append(el("div", { class: "item" }, el("img", { src: it.art, alt: "", loading: "lazy" }), el("span", { class: "nm" }, it.title), btn));
  });
  function vend(it, btn) {
    btn.classList.add("lit"); setTimeout(() => btn.classList.remove("lit"), 600);
    inTray = it; clunk();
    tray.replaceChildren(el("div", { class: "drop" }, el("img", { src: it.art, alt: "" }), el("span", {}, it.title), el("em", {}, "取り出す→")));
    tray.scrollIntoView({ behavior: "smooth", block: "center" });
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
  const listen = el("button", { type: "button", class: "ghost", onclick: () => {
    const on = wave.classList.toggle("on"); listen.textContent = on ? "■ 止める" : "▶ 試聴 30秒";
    if (on) noise(120); log("preview", { title: it.title, on });
  } }, "▶ 試聴 30秒");
  const buy = el("button", { type: "button", onclick: () => {
    stampAgain("お買い上げ");
    $("#mBody").textContent = "ありがとさん。決済が済んだらすぐ、ここからダウンロードできる。";
    buy.replaceWith(el("span", { class: "m-dl" }, "⬇ MP3 / WAV（デモのため実ファイルなし）"));
    clunk(); log("buy", { title: it.title, price: it.price });
  } }, `買う ¥${it.price.toLocaleString()}`);
  openModal({
    stamp: "魂", title: it.title,
    body: it.kind === "album" ? "アルバム" : "シングル",
    extra: [el("img", { src: it.art, alt: "" }),
      el("div", { class: "m-price" }, `¥${it.price.toLocaleString()}`, el("small", {}, "（案）帝国民は先行・割引")),
      wave, el("div", { class: "m-row" }, listen, buy)],
    demo: "試聴と本体の音源は、本番で自前の置き場から配る。決済は Stripe。",
  });
}

// ---------- 入国管理局（月額・案）----------
const PASSES = [
  { kind: "通行手形 壱", name: "町民", price: 480, perks: ["毎朝の番組アーカイブ", "帝国民だけの瓦版", "名前入り入国証（画像）"] },
  { kind: "通行手形 弐", name: "常連", price: 1200, perks: ["町民のぜんぶ", "新曲の先行配信", "おたよりを番組で優先して読む"] },
  { kind: "通行手形 参", name: "旦那衆", price: 5000, perks: ["常連のぜんぶ", "提灯通りに屋号を吊るす", "こずえが番組で名前を呼ぶ"], top: true },
];
function buildPasses() {
  const box = $("#passes");
  PASSES.forEach(p => {
    box.append(el("div", { class: "pass" + (p.top ? " top" : "") },
      el("span", { class: "p-kind" }, p.kind),
      el("h3", {}, p.name),
      el("div", { class: "price" }, `¥${p.price.toLocaleString()}`, el("small", {}, " ／月（案）")),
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
$("#mClose").addEventListener("click", () => { $("#modal").hidden = true; log("pass_close"); });
$("#modal").addEventListener("click", e => { if (e.target.id === "modal") $("#modal").hidden = true; });

// ---------- 提灯通り（広告枠・案）----------
// 実在の出稿主は書かない。帝国の店と、こぶし銀座の世界の店（ゲーム・特設サイトに出てくる）と、空き枠だけ。
const LANTERNS = ["引火帝国", "やばさ商店", "ラーメン入魂", "ヤバ寿司", null, null, null];
function buildLanterns() {
  const box = $("#lanterns");
  LANTERNS.forEach(n => box.append(el("div", { class: "lantern" + (n ? "" : " empty") },
    el("div", { class: "cord" }), el("div", { class: "body" }, el("span", {}, n || "空き提灯")))));
}

// ---------- 周波数ダイヤル ----------
const secs = [...document.querySelectorAll(".sec[data-freq]")];
const F = secs.map(s => +s.dataset.freq);
// 目盛りは等間隔に置く（周波数どおりに置くとスマホで数字が重なる）
const pctI = i => (i + .5) / F.length * 100;
const scale = $("#dialScale"), needle = $("#needle");
let cur = 0;
secs.forEach((s, i) => {
  scale.append(el("span", { class: "mark", style: `left:${pctI(i)}%`, onclick: () => go(i, "mark") }, s.dataset.freq));
});
function setNeedle(i, by) {
  if (i === cur && by !== "init") return;
  cur = i;
  needle.style.left = `calc(${pctI(i)}% - 1px)`;
  $("#dialName").textContent = secs[i].dataset.name;
  scale.querySelectorAll(".mark").forEach((m, k) => m.classList.toggle("cur", k === i));
  if (by !== "init") { noise(); log("tune", { freq: F[i], by }); }
}
function go(i, by) {
  setNeedle(i, by);
  secs[i].scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}
// スクロールで針が動く
const io = new IntersectionObserver(es => {
  es.forEach(e => { if (e.isIntersecting) setNeedle(secs.indexOf(e.target), "scroll"); });
}, { rootMargin: "-45% 0px -50% 0px" });
secs.forEach(s => io.observe(s));
// 目盛りをつまんで回す
let dragging = false;
const nearest = x => {
  const r = scale.getBoundingClientRect();
  return Math.max(0, Math.min(F.length - 1, Math.floor((x - r.left) / r.width * F.length)));
};
scale.addEventListener("pointerdown", e => { dragging = true; scale.classList.add("drag"); scale.setPointerCapture(e.pointerId);
  const r = scale.getBoundingClientRect(); needle.style.left = `${e.clientX - r.left}px`; });
scale.addEventListener("pointermove", e => {
  if (!dragging) return;
  const r = scale.getBoundingClientRect();
  needle.style.left = `${Math.max(0, Math.min(r.width, e.clientX - r.left))}px`;
  if (Math.random() < .25) noise(50, .04);
});
scale.addEventListener("pointerup", e => { dragging = false; scale.classList.remove("drag"); go(nearest(e.clientX), "drag"); });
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
  if (target) setTimeout(() => { target.scrollIntoView({ behavior: "smooth", block: "center" }); target.style.outline = "2px solid var(--kin)"; }, 600);
}

// ---------- ログ表示（?debug）----------
function renderLog() {
  const p = $("#logpanel"); p.hidden = false;
  const a = JSON.parse(localStorage.getItem(LOG_KEY) || "[]");
  p.replaceChildren(
    el("button", { type: "button", onclick: () => { const b = new Blob([JSON.stringify(a, null, 1)], { type: "application/json" });
      const u = URL.createObjectURL(b); el("a", { href: u, download: "honjin_log.json" }).click(); } }, "保存"),
    el("button", { type: "button", onclick: () => { localStorage.removeItem(LOG_KEY); renderLog(); } }, "消す"),
    el("div", {}, `${a.length}件`),
    ...a.slice(-40).reverse().map(e => el("div", {}, `${e.t.slice(11, 19)} ${e.type} ${JSON.stringify(Object.fromEntries(Object.entries(e).filter(([k]) => k !== "t" && k !== "type")))}`)));
}

// ---------- 黒の艶が指先を追う ----------
let mxRaf = 0;
addEventListener("pointermove", e => {
  if (mxRaf) return;
  mxRaf = requestAnimationFrame(() => {
    document.body.style.setProperty("--mx", (e.clientX / innerWidth * 100).toFixed(1) + "%");
    document.body.style.setProperty("--my", (e.clientY / innerHeight * 100).toFixed(1) + "%");
    mxRaf = 0;
  });
}, { passive: true });

// ---------- 組み立て ----------
document.addEventListener("click", e => { const a = e.target.closest("[data-log]"); if (a) log("open", { what: a.dataset.log }); });
(async () => {
  buildPasses(); buildLanterns();
  const [items] = await Promise.all([buildKawaraban(), buildVending()]);
  buildTheater(items);
  welcome();
  if (location.hash && !params.get("to")) document.querySelector(location.hash)?.scrollIntoView();
  if (debug) renderLog();
})();

// 筆文字の勢い（2026-12-09）：一字ずつ大きさと傾きを変える。頭の字を大きく、あとは字の形で決まる小さな揺れ。
document.querySelectorAll("[data-ink]").forEach(el => {
  const chars = [...el.textContent.trim()];
  el.setAttribute("aria-label", chars.join(""));
  el.textContent = "";
  chars.forEach((ch, i) => {
    const h = (ch.codePointAt(0) * 2654435761) >>> 0;          // 字ごとに決まる揺れ（毎回同じ）
    const s = i === 0 ? 1.16 : .9 + (h % 13) / 100;
    const r = ((h >> 4) % 9) - 4;
    const c = document.createElement("span");
    c.className = "fude-c"; c.textContent = ch; c.setAttribute("aria-hidden", "true");
    c.style.cssText = `--s:${s};--r:${r}deg;--dy:${((h >> 8) % 5) - 2}px`;
    el.append(c);
  });
});
