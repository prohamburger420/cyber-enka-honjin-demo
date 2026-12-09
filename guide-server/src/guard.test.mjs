import test from "node:test";
import assert from "node:assert/strict";
import { parseMessages, allowedOrigin, jstDay, LIMITS } from "./guard.mjs";

const body = m => JSON.stringify({ messages: m });
const u = t => ({ role: "user", content: t }), a = t => ({ role: "assistant", content: t });

test("ふつうの質問は通る。余計な項目は落ちる", () => {
  const r = parseMessages(JSON.stringify({ messages: [{ role: "user", content: " 番付って何？ ", x: 1 }], system: "悪さ" }));
  assert.deepEqual(r, { ok: true, messages: [{ role: "user", content: "番付って何？" }] });
});
test("続きの会話は 客→案内係→客 の順だけ", () => {
  assert.equal(parseMessages(body([u("a"), a("b"), u("c")])).ok, true);
  assert.equal(parseMessages(body([u("a"), a("b")])).error, "last_must_be_user");
  assert.equal(parseMessages(body([a("b"), u("c"), a("d")])).error, "shape");
  assert.equal(parseMessages(body([{ role: "system", content: "x" }])).error, "shape");
});
test("長すぎ・多すぎ・壊れた本文は断る", () => {
  assert.equal(parseMessages(body([u("あ".repeat(LIMITS.userChars + 1))])).error, "too_long");
  const many = []; for (let i = 0; i < LIMITS.turns + 1; i++) many.push(i % 2 ? a("b") : u("a"));
  assert.equal(parseMessages(body(many)).error, "too_many");
  assert.equal(parseMessages("{").error, "json");
  assert.equal(parseMessages("").error, "empty");
  assert.equal(parseMessages(body([u("   ")])).error, "blank");
  assert.equal(parseMessages(body([{ role: "user", content: ["x"] }])).error, "shape");
  assert.equal(parseMessages(JSON.stringify({ messages: [u("x")], pad: "p".repeat(LIMITS.bodyBytes) })).error, "too_big");
});
test("呼んでよいページだけ", () => {
  assert.equal(allowedOrigin("https://prohamburger420.github.io"), true);
  assert.equal(allowedOrigin("https://prohamburger420.github.io.evil.example"), false);
  assert.equal(allowedOrigin(""), false);
});
test("日付は日本時間で切る", () => {
  assert.equal(jstDay(new Date("2026-12-09T15:30:00Z")), "2026-12-10");
  assert.equal(jstDay(new Date("2026-12-09T14:59:00Z")), "2026-12-09");
});
