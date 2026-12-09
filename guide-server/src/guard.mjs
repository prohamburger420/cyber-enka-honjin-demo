// 案内係の入口の決まり。外から来たものは全部ここを通す（鍵とお金を守る所）。
export const LIMITS = { turns: 12, userChars: 400, botChars: 3000, bodyBytes: 20000 };

// 呼んでよいページ。本陣のページと、手元で試すときのアドレスだけ。
export const ALLOWED = [
  "https://prohamburger420.github.io",
  "http://127.0.0.1:8765",
  "http://localhost:8765",
];
export const allowedOrigin = o => ALLOWED.includes(o);

// 届いた本文 → Claude に渡す会話。決まりに合わなければ理由を返す。
export function parseMessages(raw) {
  if (typeof raw !== "string" || !raw.length) return { ok: false, error: "empty" };
  if (new TextEncoder().encode(raw).length > LIMITS.bodyBytes) return { ok: false, error: "too_big" };
  let data;
  try { data = JSON.parse(raw); } catch { return { ok: false, error: "json" }; }
  const list = data && data.messages;
  if (!Array.isArray(list) || !list.length) return { ok: false, error: "messages" };
  if (list.length > LIMITS.turns) return { ok: false, error: "too_many" };
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const m = list[i] || {};
    const role = i % 2 === 0 ? "user" : "assistant";          // 客→案内係→客… の順だけ受ける
    if (m.role !== role || typeof m.content !== "string") return { ok: false, error: "shape" };
    const text = m.content.trim();
    if (!text) return { ok: false, error: "blank" };
    if (text.length > (role === "user" ? LIMITS.userChars : LIMITS.botChars)) return { ok: false, error: "too_long" };
    out.push({ role, content: text });                         // ほかの項目は捨てる
  }
  if (out.length % 2 === 0) return { ok: false, error: "last_must_be_user" };
  return { ok: true, messages: out };
}

// 日本の日付（1日の上限を数える単位）
export const jstDay = (d = new Date()) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
