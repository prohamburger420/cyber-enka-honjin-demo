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
// 「ネオンしぐれ CYBER ENKA FUNKY Ver. by 紅阪えな」→ ["ネオンしぐれ CYBER ENKA FUNKY Ver.", "紅阪えな"]（ranking/rank.py と同じ決まり）
const ARTISTS = ["紅阪えな", "雷音こずえ", "金切みそら", "ドクター・ペ", "スパゲティ墨須（すみす）", "呼魂ひかり"];
function splitArtist(title) {
  let t = cleanTitle(title); const found = ARTISTS.filter(a => t.includes(a));
  found.forEach(a => { t = t.replace(a, ""); });
  return [t.trim().replace(/\s+by$|[/／]$|と$/, "").trim(), found.join("・")];
}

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
// 紙吹雪・花火の色：朱・金・白（祝いの紙の色）。流行りのネオン色は使わない
const NEON = ["#e8381c", "#e9c46a", "#f4efe4", "#c8102e", "#f0a04b", "#fff7e0"];

// ---------- 祭馬町（後ろの街）----------
// 背景はプロハンさんのゲーム『こぶし銀座3丁目 電脳芸能事務所』の背景画。itch.io の公開ビルドを直接参照している
// （デモ用。ビルドを上げ直すと URL が変わって消える。本番は軽い形式に縮めて本陣側に置く）。
// 1枚 3MB ほどあるので、最初は通りの1枚だけ読み、残りは近づいてから読む。
const ART = "https://html-classic.itch.zone/html/19658886/assets/production/";
const scenes = [...document.querySelectorAll(".scene")];
let px = 0, py = 0;
function buildTown() {
  const load = sc => { if (!sc.dataset.loaded) { sc.style.backgroundImage = `url("${ART}${sc.dataset.img}")`; sc.dataset.loaded = "1"; } };
  load(scenes[0]);
  // 花びら（ゲームの表紙にも舞っとる桜）
  if (!reduced) for (let i = 0; i < 16; i++) {
    const p = el("i"); p.style.cssText = `left:${Math.random() * 100}vw;--d:${9 + Math.random() * 9}s;--dl:${-Math.random() * 18}s;--x:${-60 - Math.random() * 200}px;transform:scale(${.6 + Math.random() * .8})`;
    $("#petals").append(p);
  }
  const frame = () => {
    const y = scrollY + innerHeight * .5;
    const tops = scenes.map(sc => document.getElementById(sc.dataset.from).offsetTop);
    let k = 0; tops.forEach((t, i) => { if (y >= t) k = i; });
    if (scenes[k + 1] && y > tops[k + 1] - innerHeight * 1.5) load(scenes[k + 1]);   // 次の場面は手前で読んでおく
    scenes.forEach((sc, i) => {
      sc.classList.toggle("on", i === k);
      if (i !== k) return;
      load(sc);
      const end = tops[i + 1] ?? document.body.scrollHeight;
      const t = Math.max(0, Math.min(1, (y - tops[i]) / (end - tops[i])));   // その場面の中でどこまで歩いたか
      sc.style.setProperty("--z", (1 + t * .35).toFixed(3));                 // 奥へ寄る
    });
    scenes.forEach(sc => { sc.style.setProperty("--px", `${px}px`); sc.style.setProperty("--py", `${py}px`); });
  };
  let raf = 0;
  const req = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; frame(); }); };
  addEventListener("scroll", req, { passive: true });
  addEventListener("resize", req);
  if (!reduced) addEventListener("pointermove", e => { px = (e.clientX / innerWidth - .5) * -14; py = (e.clientY / innerHeight - .5) * -8; req(); }, { passive: true });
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
    // YouTube のチャット欄の埋め込み。embed_domain に今のホスト名を渡さないと出ない。
    // dark_theme=1 で黒地に固定する。付けないと、見る人の端末が暗い表示設定のとき
    // 「字だけ白・地は白」になって読めない（2026-12-09 実際に起きた）
    $("#chatSlot").replaceChildren(el("iframe", {
      src: `https://www.youtube.com/live_chat?v=${LIVE_ID}&embed_domain=${location.hostname}&dark_theme=1`, title: "ライブチャット",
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
  { text: "雷鳴江湖リクエスト" }, { text: "こぶし！こぶし！" }, { text: "拍手！！" }, { text: "今日も街があったかい" },
];
const recent = [];   // 直近1分の書き込み時刻（街の明るさに使う）
const titleKeys = new Map(); // 曲名の芯 → 表示名
const SONGS = [];            // リクエストできる曲の見本（MV の曲と直売所のシングル）。局の曲棚が届くまでの代わり
// リクエストできる曲は、局の送出ソフト RadioDJ の曲棚と連動させる（nordw 2026-12-09）。
// data/radio-library.json = 局の機械で songs 表から写した一覧 {status, made, songs:[{id, artist, title}]}。
// 「局に無い曲は頼めない」「局で止めてある曲は出ない」を、局のデータそのもので決める。空のあいだは上の見本を出す。
let LIBRARY = { status: "未接続", songs: [] };
getJSON("data/radio-library.json").then(j => { if (j && Array.isArray(j.songs)) LIBRARY = j; }).catch(e => log("error", { where: "radio-library", msg: e.message }));

function ingest(m, src = "sample") {
  const text = String(m.text || "").slice(0, 80);
  if (!text) return;
  // 1) デッキの電光に流す
  const led = $("#ledText"); led.textContent = (m.kind === "super" ? `【おひねり ¥${m.amount}】` : "") + text;
  led.style.animation = "none"; void led.offsetWidth; led.style.animation = "";
  // 3) 書き込みが来るたび、街の灯がひと瞬き
  const town = $("#town"); town.classList.add("blink"); setTimeout(() => town.classList.remove("blink"), 350);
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
    document.querySelectorAll(`[data-key="${CSS.escape(k)}"]`).forEach(e => { e.classList.remove("req"); void e.offsetWidth; e.classList.add("req"); });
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

// ---------- リクエスト札：お金を払って、かけたい曲を24時間ラジオでかける ----------
// 送出（局の RadioDJ）への載せ方（2026-12-09 に調べた範囲）:
//  A. いまの朝の番組と同じ道＝時刻つきの M3U を RadioDJ のイベントが「先頭に」読み込む。実績のある道。
//     → 「毎時のリクエスト枠」にまとめれば確実。こずえが名前とひと言を読んでから曲、も今の台本生成で作れる。
//  B. RadioDJ 自前のリクエスト機能（requests 表＋Online Requests プラグイン）。すぐかかるが、
//     外から書いた依頼が拾われるかは未確認（フォーラムに答えが無い）。局のPCで一度試す必要がある。
//  C. REST の LoadTrackToTop は 2.0.4.x で失敗の報告があり、あてにしない。
const REQ_PRICE = 300; // 案
$("#reqBtn").addEventListener("click", () => {
  const fromStation = LIBRARY.songs.length > 0;
  const list = fromStation ? LIBRARY.songs.map(x => ({ v: String(x.id), t: x.artist ? `${x.title}／${x.artist}` : x.title })) : SONGS.map(t => ({ v: t, t }));
  const sel = el("select", { "aria-label": "かけたい曲" }, ...list.map(x => el("option", { value: x.v }, x.t)));
  const src = el("small", { class: "req-src" }, fromStation ? `局の曲棚から ${list.length}曲（${(LIBRARY.made || "").slice(0, 10)} の写し）` : "曲の一覧は見本。本番は局の曲棚（RadioDJ）にある曲だけが並ぶ");
  const name = el("input", { placeholder: "呼ばれたい名前（こずえが読む）", maxlength: "20" });
  const msg = el("input", { placeholder: "ひと言（40字まで）", maxlength: "40" });
  const pay = el("button", { type: "button", onclick: () => {
    stampAgain("受付");
    $("#mBody").textContent = `「${sel.value}」を次のリクエスト枠でかける。${name.value ? name.value + "さん、" : ""}こずえが名前を読んでから流すよ。`;
    pay.replaceWith(el("span", { class: "m-dl" }, "次の枠：毎時30分（案）"));
    ingest({ text: `${sel.value} リクエスト`, kind: "super", amount: REQ_PRICE }, "request");
    log("request_pay", { song: sel.value, hasName: !!name.value, hasMsg: !!msg.value });
  } }, `¥${REQ_PRICE} 払ってリクエスト`);
  openModal({ stamp: "リクエスト", title: "ラジオにリクエスト", body: "局にある曲から選ぶ。こずえが名前とひと言を読んで、その曲をかける。",
    extra: [el("div", { class: "req-form" }, "かけたい曲", sel, src, name, msg), el("div", { class: "m-row" }, pay)],
    demo: "デモのためここで止まります。値段は案。本番は決済のあと、局の送出ソフトに「毎時のリクエスト枠」として載せる。" });
  log("request_open");
});

// ---------- 案内係：大事な点から順に連れて回る ----------
// 用意した答え（下の TOUR と QA）が土台。AI（Claude）に聞く欄は、裏口が開いている時だけ出る。
// 裏口＝guide-server/（Netlify の関数）。鍵はそこにだけあり、このページには無い。
// ★2026-12-09 nordw「いまは止めておく」：AI の料金の払い方が決まるまで裏口は閉じてある。開け方は guide-server/README.md。
const GUIDE_URL = "https://cyber-enka-honjin-guide.netlify.app/api/guide";
let aiOpen = null, aiTalk = [];
async function aiCheck() {
  if (aiOpen !== null) return;
  try { const r = await fetch(GUIDE_URL); aiOpen = r.ok && (await r.json()).open === true; }
  catch (e) { aiOpen = false; }
  $("#gAsk").hidden = !aiOpen;
  $("#gMode").textContent = aiOpen ? "質問は AI（Claude）に送られ、案内を良くするために記録される" : "用意した案内。AI に聞く口は、いまは閉めてある";
  log("guide_ai_state", { open: aiOpen });
}
async function aiAsk(q) {
  const body = $("#guideBody"), out = el("p", { class: "ai-out" }, "……"), go = el("div", { class: "ai-go" });
  body.replaceChildren(el("h4", {}, q), out, go);      // 答えは字として入れる（外から来た字を HTML として解釈させない）
  $("#gPos").textContent = "質問";
  aiTalk.push({ role: "user", content: q });
  while (aiTalk.length > 11) aiTalk.splice(0, 2);
  const t0 = performance.now();
  try {
    const r = await fetch(GUIDE_URL, { method: "POST", body: JSON.stringify({ messages: aiTalk }) });
    if (!r.ok) throw Object.assign(new Error("http"), { status: r.status });
    const rd = r.body.getReader(), dec = new TextDecoder();
    let text = "";
    for (;;) {
      const { done, value } = await rd.read();
      if (done) break;
      text += dec.decode(value, { stream: true }); out.textContent = text; body.scrollTop = body.scrollHeight;
    }
    if (!text.trim()) throw new Error("empty");
    aiTalk.push({ role: "assistant", content: text.slice(0, 3000) });
    // 答えに出てきた店へ行く札
    [...document.querySelectorAll(".sec[data-name]")].filter(x => text.includes(x.dataset.name)).slice(0, 3).forEach(x =>
      go.append(el("button", { type: "button", onclick: () => { x.scrollIntoView({ behavior: reduced ? "auto" : "smooth" }); log("guide_ai_go", { to: x.id }); } }, `${x.dataset.name}へ`)));
    log("guide_ai", { q, ms: Math.round(performance.now() - t0), len: text.length, turns: aiTalk.length });
  } catch (e) {
    aiTalk.pop();
    out.textContent = e.status === 429 ? "今日はもう聞ける数を使い切ったの。下の札か「次」で案内を進めてね。" : "いまは答えられないの。下の札か「次」で案内を進めてね。";
    if (e.status === 503) { aiOpen = false; $("#gAsk").hidden = true; }
    log("guide_ai_error", { q, status: e.status || null, msg: e.message });
  }
}
const TOUR = [
  ["housou", "ここが本陣", `<p>YouTube の収益が止まっても、<b>お客さんの名簿・売上・曲・番付</b>は本陣に残る。それがこの場所の役目。</p><p>柱は三本。順に案内するね。</p>`],
  ["nyukoku", "柱その一　月額の帝国民", `<p>毎月決まって入るお金。町民・常連・旦那衆の三段。</p><p>値段と特典は案。<b>決めてほしいこと①</b>。</p>`],
  ["chokubai", "柱その二　魂直売所", `<p>外のストアに飛ばさず、ここで売り切る。お客さんの名簿が本陣に残る。</p><p>よそのプロデューサーの作品も並べられる（委託の札がついとる三本は見本）。</p>`],
  ["chochin", "柱その三　提灯通り", `<p>広告。屋号を吊るす・番組で読む。サイバー演歌が好きな人だけが集まる場所やから、数は少なくても濃い。</p>`],
  ["kawaraban", "番付　界の物差しを持つ", `<p>再生・SNS・チャット・売上・カラオケを足した<b>サイバー演歌番付</b>。毎週出す。</p><p>物差しを持っとる所が胴元。<b>毎週たまる記録は、三年たつと誰にも真似できん財産</b>になる。</p><p><span class="real">YouTube の数字は本物</span>、<span class="smp">ほかは見本</span>。重みの配分が<b>決めてほしいこと②</b>。</p>`],
  ["chouba", "帳場　預かって、割って、届ける", `<p>よその作品を預かったとき、売上と会費と広告を<b>自動で割って月末に送る</b>。共作も一行で割れる。</p><p>取り分の率が<b>決めてほしいこと③</b>。</p>`],
  ["housou", "街は生きとる", `<p>ラジオを差すとチャットも開く。書き込みで街が変わる。<b>リクエスト札</b>でお金を払うと、かけたい曲がラジオでかかる。</p><p>ここで「こぶし」「8888」「祝」と打ってみて。</p>`],
  ["housou", "ほんまもんと見本", `<ul><li class="real">本物：街の絵（ゲームの背景）、ラジオとチャット、MV、YouTube の再生数、番付と分配の計算</li><li class="smp">見本：課金、SNS・チャット・売上の数字、委託の三本、チャットの反応に使う書き込み、リクエスト</li></ul><p>決めてほしいのは三つだけ：<b>①会費の値段 ②番付の重み ③取り分の率</b>。</p>`],
];
const QA = [
  ["お金はどう入る？", "housou", `<p>三本。<b>月額の会費</b>、<b>直売所の売上</b>、<b>提灯通りの広告</b>。それにリクエスト札。どれも YouTube を通らん。</p>`],
  ["よその人の作品は？", "chouba", `<p>預かれる。作品ごとに「権利の持ち分」と「渡す割合」を一行書くだけで、月末に自動で割って送る。</p>`],
  ["YouTube が止まったら？", "housou", `<p>映像の置き場を差し替えるだけ。お客さんの名簿・売上・番付・音源は本陣が持っとるから、商いは止まらん。</p>`],
];
let gStep = 0;
function guideShow(target, title, html) {
  $("#guideBody").innerHTML = `<h4>${title}</h4>${html}`;   // 中身はこのファイルに書いた決まった文だけ（外から来た字は入れない）
  document.querySelectorAll(".sec.spot").forEach(x => x.classList.remove("spot"));
  const sec = document.getElementById(target);
  sec.classList.add("spot"); sec.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
}
function guideStep(i) {
  gStep = Math.max(0, Math.min(TOUR.length - 1, i));
  guideShow(...TOUR[gStep]);
  $("#gPos").textContent = `${gStep + 1} / ${TOUR.length}`;
  $("#gPrev").disabled = gStep === 0; $("#gNext").disabled = gStep === TOUR.length - 1;
  log("guide_step", { step: gStep + 1 });
}
function guideOpen(on) {
  $("#guide").hidden = !on; $("#guideBtn").setAttribute("aria-expanded", String(on));
  if (on) { guideStep(gStep); aiCheck(); } else document.querySelectorAll(".sec.spot").forEach(x => x.classList.remove("spot"));
  log("guide", { on });
}
$("#guideBtn").addEventListener("click", () => guideOpen(true));
$("#guideClose").addEventListener("click", () => guideOpen(false));
$("#gPrev").addEventListener("click", () => guideStep(gStep - 1));
$("#gNext").addEventListener("click", () => guideStep(gStep + 1));
$("#gAsk").addEventListener("submit", ev => {
  ev.preventDefault();
  const q = $("#gQ").value.trim();
  if (!q || !aiOpen) return;
  $("#gQ").value = ""; aiAsk(q);
});
QA.forEach(([q, target, html]) => $("#gChips").append(el("button", { type: "button", onclick: () => { guideShow(target, q, html); $("#gPos").textContent = "質問"; log("guide_q", { q }); } }, q)));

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
  radio: ["ラジオでかかった", "--radio", "回"],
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
        el("div", { class: "bzd-title" }, `${rankName(e.rank - 1)}　${e.title}`, el("small", {}, `${e.artist}　番付に${e.weeks}週目`)),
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
  items.filter(it => /【MV】|\[MV\]/.test(it.title)).forEach(it => { const [song, who] = splitArtist(it.title); SONGS.push(who ? `${song}／${who}` : song); });

  // 棚：斜めに並んだ8トラ。抜くと開く（MVは映写小屋で、それ以外はYouTubeで）
  items.slice(0, 14).forEach((it, i) => {
    const isMV = /【MV】|\[MV\]|^サイバー演歌MV/.test(it.title);
    const c = eight({ art: it.thumb, title: cleanTitle(it.title), sub: it.views ? `${it.views.toLocaleString()}回` : "公開中",
      key: titleKey(it.title),
      onclick: () => {
        log("open_video", { id: it.id, from: "rack", mv: isMV });
        if (isMV && theaterPlay) { $("#eisha").scrollIntoView({ behavior: reduced ? "auto" : "smooth" }); theaterPlay(it.id); }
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
    const [song, who] = splitArtist(it.title);
    const c = el("button", { class: "bill", type: "button", "data-key": titleKey(it.title), onclick: () => play(it) },
      el("span", { class: "no" }, String(i + 1).padStart(2, "0")), el("img", { src: it.thumb, alt: "", loading: "lazy" }),
      el("span", {}, el("b", {}, song + (tracks[it.id] ? "（唄）" : "")), el("small", {}, who || "引火帝国")));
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
    carts.forEach((c, id) => { if (id === it.id) c.setAttribute("aria-current", "true"); else c.removeAttribute("aria-current"); });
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
  items.filter(it => it.kind === "single" && !it.sample).forEach(it => SONGS.push(it.title));
  const glass = $("#vmGlass"), tray = $("#vmTray");
  let inTray = null;
  items.forEach((it, i) => {
    const btn = el("button", { type: "button", "aria-label": `${it.title} ¥${it.price}`, onclick: () => vend(it, btn, i) },
      el("span", {}, `¥${it.price.toLocaleString()}`), el("small", {}, it.kind === "album" ? "アルバム" : "シングル"));
    const itaku = (it.rights || []).some(r => PRODUCERS[r.producer]?.kind === "委託");
    glass.append(el("div", { class: "item", "data-kind": it.kind, "data-itaku": itaku ? "1" : "" }, eight({ tag: "div", art: it.art, title: it.art ? null : it.title, key: titleKey(it.title), onclick: () => vend(it, btn, i) }),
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
    tray.replaceChildren(el("div", { class: "drop" }, eight({ tag: "div", art: it.art })),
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
  { kind: "通行手形 参", name: "旦那衆", price: 5000, perks: ["常連のぜんぶ", "提灯通りに屋号を吊るす", "こずえが番組で名前を呼ぶ"], top: true, open: true },
];
// 上限は作らない（nordw 2026-12-09「5000円をマックスにするのではなく、払いたくて払えれば青天井」）。旦那衆は ¥5,000 から上、好きな額。
// 金額の段ごとに入れる部屋（チャット）を分ける。★表の札には書かない。入国した人にだけ、入れる部屋を見せる。
// 自分の段より上の部屋は名前も出さない（「この上にも部屋がある」とだけ）。段の切り方と名前は案。
const ROOMS = [[480, "町民の間"], [1200, "常連の間"], [5000, "旦那衆の座敷"], [10000, "奥座敷"], [30000, "離れ"], [100000, "天守"]];
function buildPasses() {
  PASSES.forEach(p => {
    $("#passes").append(el("div", { class: "kifuda" + (p.top ? " top" : "") },
      el("span", { class: "p-kind" }, p.kind), el("h3", {}, p.name),
      el("div", { class: "price" }, `¥${p.price.toLocaleString()}`, el("small", {}, p.open ? "から／月（案）" : "／月（案）")),
      el("ul", {}, ...p.perks.map(x => el("li", {}, x))),
      p.open ? el("label", { class: "p-open" }, "上はお気持ちで。上限なし",
        el("input", { type: "number", min: p.price, step: 1000, value: p.price, inputmode: "numeric", "aria-label": "月の額（円）" })) : "",
      el("button", { type: "button", onclick: ev => {
        const inp = ev.currentTarget.parentElement.querySelector(".p-open input");
        openPass(p, inp ? Math.max(p.price, Math.floor(Number(inp.value) || p.price)) : p.price);
      } }, "入国する")));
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
function openPass(p, amount = p.price) {
  // 本番はここで Stripe の月額決済へ。決まった額（町民・常連）は値札ひとつ、旦那衆は入れた額で月額を作る。
  const mine = ROOMS.filter(([min]) => amount >= min), more = ROOMS.length - mine.length;
  const rooms = el("div", { class: "m-rooms" }, el("b", {}, "この手形で入れる部屋"),
    el("ul", {}, ...mine.map(([, n]) => el("li", {}, n)), more ? el("li", { class: "dim" }, "……この上にも部屋がある") : ""));
  openModal({ stamp: "入国許可", title: `${p.name}（¥${amount.toLocaleString()}／月）`, body: "帝国民として入国を許可する。",
    extra: [rooms],
    demo: "デモのため、ここで止まります。本番は Stripe の月額決済の画面に移ります。部屋のことは表の札には書かず、入国した人にだけ見せる。部屋の中（チャット）はまだ作っていない。段の切り方は案。" });
  log("pass_open", { name: p.name, amount, rooms: mine.length });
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
  if (params.has("guide")) guideOpen(true);   // プロハンさんに渡す URL は ?guide を付ける
  if (debug) renderLog();
})();
