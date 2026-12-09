// 本陣の案内係（AI）の裏口。ページからの質問を受けて、Claude の答えを流しながら返す。
// 鍵（ANTHROPIC_API_KEY）は Netlify の環境変数にだけ置く。ページ側にもこのリポジトリにも置かない。
//
// ★入口は「閉じている」が既定。開けるのは人が決めてから（下の「開け閉め」）。
//   2026-12-09 の出来事：鍵を入れる前に AI が答えた。Netlify は関数に自前の AI 経路の鍵
//   （ANTHROPIC_API_KEY / ANTHROPIC_BASE_URL）を黙って入れる。料金は Netlify のクレジットから引かれ、
//   無料枠（月300・チーム全サイト共用）を使い切ると全サイトが止まる。実測：Opus 5.5 で1問 約3〜6クレジット。
//   → 鍵の有無では閉まらないので、開け閉めを自分で持つ。
//
// 開け閉めと上限（再デプロイなしで変えられる。Netlify の Blobs の store「guide」の key「config」）
//   開ける： netlify blobs:set guide config '{"open":true,"model":"claude-opus-5-5","daily":20,"monthly":300}'
//   閉める： netlify blobs:set guide config '{"open":false}'
//   model を省くと claude-opus-5-5。daily / monthly は答える回数の上限（日本時間で数える）。
//
// お金の歯止め（外から誰でも叩ける入口なので重ねてある）
//   1. 呼んでよいページだけ受ける（guard.mjs の ALLOWED）。ブラウザ以外からは偽れるので、これだけに頼らない
//   2. 同じ人（IP）は1分に 10 回まで（下の config.rateLimit。Netlify が手前で止める）
//   3. 1日・1か月の合計回数の上限（上の config）
//   4. 1回の質問は 400 字まで・会話は 12 往復分まで・答えは max_tokens まで
//   ★自分の Anthropic の鍵で払うなら、Netlify の環境変数 ANTHROPIC_API_KEY に入れて上げ直す（入れてあれば
//     Netlify は上書きしない）。その鍵には Anthropic の管理画面で月の上限額を必ず入れる。
import Anthropic from "@anthropic-ai/sdk";
import { getStore } from "@netlify/blobs";
import { SYSTEM } from "../../src/knowledge.mjs";
import { allowedOrigin, parseMessages, jstDay } from "../../src/guard.mjs";

const DEFAULTS = { open: false, model: "claude-opus-5-5", daily: 20, monthly: 300 };
const DATA = process.env.GUIDE_DATA_BASE || "https://prohamburger420.github.io/cyber-enka-honjin-demo/data/";

const json = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });

// ---- いまの番付と帳場（ページが読んでいるのと同じ JSON を読んで、短くして渡す）----
let live = { at: 0, text: "" };
async function liveData() {
  if (Date.now() - live.at < 10 * 60e3 && live.text) return live.text;
  try {
    const [r, l] = await Promise.all(["ranking.json", "ledger.json"].map(async f => {
      const res = await fetch(DATA + f, { signal: AbortSignal.timeout(4000) });
      if (!res.ok) throw new Error(`${f} ${res.status}`);
      return res.json();
    }));
    const digest = {
      番付: {
        週: r.week, 期間: r.period, 種類: r.kind, 所ごとの持ち点: r.weights,
        所の状態: Object.fromEntries(Object.entries(r.sources || {}).map(([k, v]) => [k, v.status + (v.basis ? `（${v.basis}）` : "")])),
        上位: (r.entries || []).slice(0, 10).map(e => ({ 位: e.rank, 曲: e.title, 歌: e.artist, 点: e.points, 内訳: e.parts, 元の量: e.raw })),
      },
      帳場: { 月: l.month, 注意: "数字はぜんぶ見本", 入金: l.income, 決まり: l.rules, 制作者: (l.producers || []).map(p => ({ 名: p.name, 見本: !!p.sample, 売上の分: p.sales, 会費の山: p.member, 広告の山: p.ads, 合計: p.total, 払い方: p.payout })), 本陣: l.house },
    };
    live = { at: Date.now(), text: JSON.stringify(digest) };
  } catch (e) {
    console.error(JSON.stringify({ t: "guide_data_error", error: String(e) }));
    if (!live.text) return "（いまの番付と帳場の数字は読めなかった。数字を聞かれたら、いま手元に無いと答える）";
  }
  return live.text;
}

// ---- 開け閉めと上限を読む。読めない・書いてないときは「閉じている」----
const store = () => getStore({ name: "guide", consistency: "strong" });
async function readConfig() {
  const c = await store().get("config", { type: "json" });
  return { ...DEFAULTS, ...(c && typeof c === "object" ? c : {}) };
}
// ---- 回数の上限。数え方は「読んで足して書く」で、同時に来ると数え落とすことがある（厳密でなくてよい歯止め）----
async function underCaps(cfg) {
  const s = store(), day = jstDay();
  const keys = [[`count-${day}`, cfg.daily], [`count-${day.slice(0, 7)}`, cfg.monthly]];
  const counts = await Promise.all(keys.map(([k]) => s.get(k).then(v => Number(v || 0))));
  if (counts.some((n, i) => n >= Number(keys[i][1]))) return false;
  await Promise.all(keys.map(([k], i) => s.set(k, String(counts[i] + 1))));
  return true;
}

export default async (req, context) => {
  const origin = req.headers.get("origin") || "";
  const ok = allowedOrigin(origin);
  const cors = ok ? { "access-control-allow-origin": origin, vary: "origin" } : {};
  if (req.method === "OPTIONS") return new Response(null, { status: ok ? 204 : 403, headers: { ...cors, "access-control-allow-methods": "GET, POST", "access-control-allow-headers": "content-type", "access-control-max-age": "86400" } });
  if (!ok) return json(403, { error: "origin" });
  let cfg;
  try { cfg = await readConfig(); } catch (e) {
    console.error(JSON.stringify({ t: "guide_config_error", error: String(e) }));
    cfg = { ...DEFAULTS };                                    // 読めないときは閉じる
  }
  const open = cfg.open === true && !!process.env.ANTHROPIC_API_KEY;
  if (req.method === "GET") return json(200, { open }, cors); // ページが「いま AI に聞けるか」を確かめる口
  if (req.method !== "POST") return json(405, { error: "method" }, cors);
  if (!open) return json(503, { error: "closed" }, cors);     // ページは用意した答えに戻る

  const parsed = parseMessages(await req.text());
  if (!parsed.ok) return json(400, { error: parsed.error }, cors);

  try {
    if (!(await underCaps(cfg))) return json(429, { error: "cap" }, cors);
  } catch (e) {
    console.error(JSON.stringify({ t: "guide_cap_error", error: String(e) }));
    return json(503, { error: "cap_unavailable" }, cors);    // 数えられないときは通さない（お金の歯止めなので閉じる側に倒す）
  }

  const started = Date.now();
  const question = parsed.messages.at(-1).content;
  const client = new Anthropic();
  const stream = client.beta.messages.stream({
    model: String(cfg.model),
    max_tokens: 3000,                               // 考える分もここに入る。答えは台本で短くさせている
    output_config: { effort: "low" },               // 案内の受け答え。速さを取る
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",                           // 安全側の判定で断られたとき、別のモデルで答え直す
    system: [
      { type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } },   // 変わらない台本（ここまでを使い回す）
      { type: "text", text: "# いまの番付と帳場（ページに出ているデータ）\n" + (await liveData()) },
    ],
    messages: parsed.messages,
  });

  // 最初の一片が届くまで待つ。鍵まちがい・混雑はここで分かるので、ちゃんとした状態コードで返せる
  const events = stream[Symbol.asyncIterator]();
  let next;
  try {
    next = await events.next();
  } catch (e) {
    console.error(JSON.stringify({ t: "guide_api_error", status: e?.status, name: e?.name, message: e?.message }));
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return json(503, { error: "key" }, cors);
    if (e instanceof Anthropic.RateLimitError) return json(429, { error: "busy" }, cors);
    if (e instanceof Anthropic.APIError) return json(502, { error: "api", status: e.status }, cors);
    return json(502, { error: "unknown" }, cors);
  }

  const enc = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      try {
        for (; !next.done; next = await events.next()) {
          const ev = next.value;
          if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") controller.enqueue(enc.encode(ev.delta.text));
        }
        const final = await stream.finalMessage();
        if (final.stop_reason === "refusal") controller.enqueue(enc.encode("ごめんなさいね、その話はあたしからは答えられないのよ。本陣のことなら何でも聞いて。"));
        if (final.stop_reason === "max_tokens") controller.enqueue(enc.encode("……っと、長くなったからここまでにするわね。"));
        // 記録：何を聞かれたか・どれだけかかったか（案内を良くするため。ページにもそう書いてある）
        console.log(JSON.stringify({ t: "guide", q: question, turns: parsed.messages.length, ms: Date.now() - started, model: final.model, stop: final.stop_reason, usage: final.usage }));
        controller.close();
      } catch (e) {
        console.error(JSON.stringify({ t: "guide_stream_error", message: e?.message }));
        controller.error(e);                         // 途中で切れた。ページ側は「切れた」と出す
      }
    },
    cancel() { stream.abort(); },                    // 相手が閉じたら、作るのもやめる
  });
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", ...cors } });
};

export const config = {
  path: "/api/guide",
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
