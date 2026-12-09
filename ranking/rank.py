"""サイバー演歌番付（週間）— いくつもの所から独自に集計する総合ランキング

nordw 2026-12-09「1プラットフォームの再生回数だけでなく SNS話題量なども包括的に独自に集計した
オリコン的なサイバー演歌ランキングの設計と実装」

使い方:  python ranking/rank.py            → data/ranking.json を書く（ページが読む）
         python ranking/rank.py --check    → 計算の決まりを自分で確かめる（下の check()）
         python ranking/rank.py --confirm --day 前の週の日付 → その週を確定して data/ranking-history/ に残す
           ★この歴史が本陣の財産。3年で約150週分。重みを変えても過去の週は当時の重みのまま残る。

■ 点の決め方（「持ち点の山分け」方式）
  所（source）ごとに持ち点を決めて、その週その所での「量」の割合で曲に山分けする。
     曲の点 = Σ 所の持ち点 × (その曲の量 ÷ その所の全曲の量の合計)
  → YouTube の再生（万単位）とチャットの曲名（数件）のように桁が違っても、所ごとの重みが
    そのまま効く。重みは weights.json。プロハンさんに「YouTube 3.5割・SNS 2.5割…」と言える。
  欠点：ある所で量があるのが1曲だけだと、その所の持ち点を1曲が総取りする（週の量が少ない所ほど荒れる）。

■ 所（いまの状態は各所の status に出る。ページにもそのまま出す）
  youtube : MV の再生回数。週の増分＝今週の写しと7日前の写しの差。写しが1回分しか無いうちは「累計」で代用
  sns     : X などで曲名・ハッシュタグに触れた投稿の「人数」（同じ人の連投は1）
  chat    : 24h ラジオと朝の番組のチャットで曲名に触れた「人数×日」（同じ人は1日1回まで）
            番組側 v2/chat_collect.py が書く {messages:[{author,text,ts}], late:[...]} をそのまま読む
  sales   : 魂直売所で売れた数（シングル1本＝1、アルバムは収録曲が分かるまで数えない）
  plays   : 本陣の映写小屋で再生された数＋カラオケで歌われた数（同じ人は1日1回まで）
  radio   : 24h ラジオでかかった回数。局の送出ソフト RadioDJ の履歴（history 表）から直に数える。
            選曲は機械が回すので運が少し入る（nordw 2026-12-09「少しランダム要素も入る」）。リクエスト札でかかった分も入る。
            data/snap/radio/*.json = {"plays":[{"ts":"2026-12-08T10:03:00","artist":"…","title":"…"}]} を読む。
            ★RadioDJ は履歴を日数で自動的に消す（設定「Keep History For?」）。消える前に毎日写しを取ること。
            ★リクエストで順位が買える道になるので、持ち点は小さめ（10）。上げるならリクエスト分の数え方を先に決める。

■ 不正よけ（量を「人数」で数えるのはこのため）
  同じ人の連投・連打は1日1回まで。買ったものだけ数える。重みは週ごとに変えない（変えるなら公表してから）。

■ 同じ曲の別録音（例：ネオンしぐれ が2本）
  曲名の芯（titleKey）でつながる。SNS とチャットの量は芯が同じ録音に等分。YouTube・再生は録音ごと。
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import re
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
SNAP = DATA / "snap"
JST = dt.timezone(dt.timedelta(hours=9))

# 帝国の歌い手（曲名から歌い手を切り出すのに使う）
ARTISTS = ["紅阪えな", "雷音こずえ", "金切みそら", "ドクター・ペ", "スパゲティ墨須（すみす）", "呼魂ひかり"]
MV_RE = re.compile(r"【MV】|\[MV\]|^サイバー演歌MV")


def clean_title(t: str) -> str:
    return re.sub(r"【MV】|\[MV\]|\s*#\S+", "", t).strip()


def title_key(t: str) -> str:
    """曲名の芯：「【MV】ネオンしぐれ CYBER ENKA…」→「ネオンしぐれ」（ページの app.js と同じ決まり）"""
    return re.split(r"[\s/／]", clean_title(t))[0]


def split_artist(t: str) -> tuple[str, str]:
    t = clean_title(t)
    found = [a for a in ARTISTS if a in t]
    for a in found:
        t = t.replace(a, "")
    t = re.sub(r"\s+by\s*$|[/／]\s*$|と\s*$", "", t.strip()).strip(" 　/／")
    return t, "・".join(found)


def week_of(d: dt.date) -> tuple[str, dt.date, dt.date]:
    mon = d - dt.timedelta(days=d.weekday())
    y, w, _ = d.isocalendar()
    return f"{y}-W{w:02d}", mon, mon + dt.timedelta(days=6)


def load(p: Path):
    return json.loads(p.read_text(encoding="utf-8"))


# ---------------- 所ごとの量 ----------------
def youtube(songs, day):
    """写し data/snap/youtube/YYYY-MM-DD.json = {"taken": ISO, "views": {動画ID: 回数}}"""
    snaps = sorted((SNAP / "youtube").glob("*.json"))
    if not snaps:
        return {}, {"status": "未接続", "note": "写しが無い"}
    cur = load(snaps[-1])
    cur_day = dt.date.fromisoformat(snaps[-1].stem)
    old = [s for s in snaps if (cur_day - dt.date.fromisoformat(s.stem)).days >= 7]
    if old:
        prev = load(old[-1])["views"]
        vol = {s["id"]: max(0, (cur["views"].get(s["id"]) or 0) - (prev.get(s["id"]) or 0)) for s in songs}
        return vol, {"status": "実データ", "basis": f"{old[-1].stem}→{snaps[-1].stem} の増分"}
    vol = {s["id"]: cur["views"].get(s["id"]) or 0 for s in songs}
    return vol, {"status": "実データ", "basis": f"累計（{snaps[-1].stem} の値。7日後の写しから週の増分に切り替わる）"}


def people_mentions(messages, songs, per_day=True):
    """曲名の芯に触れた人数。同じ人は（1日）1回まで。芯が同じ録音には等分"""
    by_key = defaultdict(list)
    for s in songs:
        by_key[s["key"]].append(s["id"])
    seen, vol = set(), defaultdict(float)
    for m in messages:
        text, who = m.get("text") or "", m.get("author") or "?"
        d = (m.get("ts") or "")[:10] if per_day else ""
        for k, ids in by_key.items():
            if len(k) >= 3 and k in text and (who, d, k) not in seen:
                seen.add((who, d, k))
                for i in ids:
                    vol[i] += 1 / len(ids)
    return dict(vol)


def chat(songs, mon, sun):
    msgs = []
    for p in sorted((SNAP / "chat").glob("*.json")):
        j = load(p)
        msgs += (j.get("messages") or []) + (j.get("late") or [])
    msgs = [m for m in msgs if mon.isoformat() <= (m.get("ts") or "")[:10] <= sun.isoformat()]
    if not msgs:
        return None, {"status": "未接続", "note": "今週のチャットの写しが無い"}
    return people_mentions(msgs, songs), {"status": "実データ", "basis": f"{len(msgs)}件の書き込み"}


def radio(songs, mon, sun):
    """ラジオでかかった回数。曲名の芯が題に入っていれば1回。同じ時刻・同じ題の重なり（写しの重複）は1回"""
    plays = []
    for p in sorted((SNAP / "radio").glob("*.json")):
        plays += load(p).get("plays") or []
    plays = {((m.get("ts") or "")[:19], m.get("title") or "") for m in plays
             if mon.isoformat() <= (m.get("ts") or "")[:10] <= sun.isoformat()}
    if not plays:
        return None, {"status": "未接続", "note": "今週のラジオの履歴の写しが無い"}
    by_key = defaultdict(list)
    for s in songs:
        by_key[s["key"]].append(s["id"])
    vol = defaultdict(float)
    for _, title in plays:
        for k, ids in by_key.items():
            if len(k) >= 3 and k in title:
                for i in ids:
                    vol[i] += 1 / len(ids)
    return dict(vol), {"status": "実データ", "basis": f"局の履歴 {len(plays)}件"}


def sample(name, songs):
    """まだ集める仕組みが無い所の見本（ページに「見本」と出る）。曲名の芯で持つ"""
    p = SNAP / "sample.json"
    if not p.exists():
        return None, {"status": "未接続"}
    j = load(p)
    per_key = j.get(name) or {}
    if not per_key:
        return None, {"status": "未接続"}
    n = defaultdict(int)
    for s in songs:
        n[s["key"]] += 1
    vol = {s["id"]: per_key.get(s["key"], 0) / n[s["key"]] for s in songs}
    return vol, {"status": "見本", "note": j.get("_note", "")}


# ---------------- 集計 ----------------
def score(songs, volumes, weights):
    """持ち点の山分け。volumes = {所: {曲ID: 量}}"""
    pts = {s["id"]: {} for s in songs}
    for src, vol in volumes.items():
        tot = sum(vol.values())
        for s in songs:
            pts[s["id"]][src] = round(weights[src] * 100 * (vol.get(s["id"], 0) / tot), 1) if tot else 0.0
    return pts


def build(day: dt.date):
    weights = load(ROOT / "ranking" / "weights.json")["weights"]
    items = load(DATA / "ugoki.json")["items"]
    songs = []
    for it in items:
        if not MV_RE.search(it["title"]):
            continue
        t, a = split_artist(it["title"])
        songs.append({"id": it["id"], "title": t, "artist": a, "key": title_key(it["title"]),
                      "thumb": it.get("thumb"), "link": it.get("link")})
    wk, mon, sun = week_of(day)
    volumes, sources = {}, {}
    v, sources["youtube"] = youtube(songs, day)
    volumes["youtube"] = v
    v, sources["chat"] = chat(songs, mon, sun)
    if v is None:
        v, sources["chat"] = sample("chat", songs)
    if v is not None:
        volumes["chat"] = v
    for name in ("sns", "sales", "plays"):
        v, sources[name] = sample(name, songs)
        if v is not None:
            volumes[name] = v
    v, sources["radio"] = radio(songs, mon, sun)
    if v is None:
        v, sources["radio"] = sample("radio", songs)
    if v is not None:
        volumes["radio"] = v
    pts = score(songs, volumes, weights)

    prev_rank, weeks_on = {}, defaultdict(int)
    for p in sorted((DATA / "ranking-history").glob("*.json")):
        if p.stem >= wk:
            continue
        for e in load(p)["entries"]:
            weeks_on[e["id"]] += 1
            prev_rank[e["id"]] = e["rank"]   # 一番新しい週で上書き

    rows = []
    for s in songs:
        total = round(sum(pts[s["id"]].values()), 1)
        rows.append({**{k: s[k] for k in ("id", "title", "artist", "key", "thumb", "link")},
                     "points": total, "parts": pts[s["id"]],
                     "raw": {src: round(volumes[src].get(s["id"], 0), 1) for src in volumes},
                     "prev": prev_rank.get(s["id"]), "weeks": weeks_on[s["id"]] + 1})
    rows.sort(key=lambda r: (-r["points"], r["title"]))
    for i, r in enumerate(rows):
        r["rank"] = i + 1
    return {
        "_note": "サイバー演歌番付（週間）。ranking/rank.py が書く。決まりは rank.py の先頭と weights.json。",
        "week": wk, "period": f"{mon.isoformat()}〜{sun.isoformat()}",
        "made": dt.datetime.now(JST).isoformat(timespec="minutes"),
        "kind": "速報" if day < sun else "確定",
        "weights": weights, "sources": sources, "entries": rows,
    }


def check():
    """壊れたら落ちる最小の確かめ"""
    songs = [{"id": "a", "key": "ネオンしぐれ"}, {"id": "b", "key": "ネオンしぐれ"}, {"id": "c", "key": "轟天雷歌"}]
    msgs = [{"author": "x", "text": "ネオンしぐれ！", "ts": "2026-12-08T01"},
            {"author": "x", "text": "ネオンしぐれ！！", "ts": "2026-12-08T02"},   # 同じ人・同じ日 → 数えない
            {"author": "x", "text": "ネオンしぐれ", "ts": "2026-12-09T01"},      # 別の日 → 数える
            {"author": "y", "text": "轟天雷歌リクエスト", "ts": "2026-12-08T03"}]
    v = people_mentions(msgs, songs)
    assert v == {"a": 1.0, "b": 1.0, "c": 1.0}, v
    p = score([{"id": "a"}, {"id": "b"}], {"youtube": {"a": 3, "b": 1}, "sns": {"a": 0, "b": 0}}, {"youtube": 40, "sns": 60})
    assert p["a"]["youtube"] == 3000.0 and p["b"]["youtube"] == 1000.0 and p["a"]["sns"] == 0.0, p
    global SNAP
    import tempfile
    keep, SNAP = SNAP, Path(tempfile.mkdtemp())
    (SNAP / "radio").mkdir()
    (SNAP / "radio" / "a.json").write_text(json.dumps({"plays": [
        {"ts": "2026-12-08T10:00:00", "title": "轟天雷歌"}, {"ts": "2026-12-08T10:00:00", "title": "轟天雷歌"},   # 写しの重なり → 1回
        {"ts": "2026-12-09T03:00:00", "title": "轟天雷歌 (Radio Edit)"}, {"ts": "2026-12-09T04:00:00", "title": "ネオンしぐれ"},
        {"ts": "2026-12-01T04:00:00", "title": "轟天雷歌"}, {"ts": "2026-12-09T05:00:00", "title": "時報"}]}), encoding="utf-8")  # 先週・曲でないもの → 数えない
    rv, rs = radio(songs, dt.date(2026, 12, 7), dt.date(2026, 12, 13))
    SNAP = keep
    assert rv == {"c": 2.0, "a": 0.5, "b": 0.5} and rs["status"] == "実データ", (rv, rs)
    assert title_key("【MV】ネオンしぐれ CYBER ENKA FUNKY Ver. by 紅阪えな") == "ネオンしぐれ"
    assert split_artist("[MV] 轟天雷歌/  雷音こずえ #サイバー演歌") == ("轟天雷歌", "雷音こずえ")
    assert week_of(dt.date(2026, 12, 9))[0] == "2026-W50"
    print("check ok")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--day", help="この日を含む週を集計（既定：今日 JST）")
    ap.add_argument("--confirm", action="store_true", help="その週の番付を確定として data/ranking-history/ に残す（毎週月曜に前の週の分を）")
    a = ap.parse_args()
    if a.check:
        check()
    else:
        day = dt.date.fromisoformat(a.day) if a.day else dt.datetime.now(JST).date()
        out = build(day)
        (DATA / "ranking.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
        if a.confirm:
            # 歴史として残す分。点の内訳と、その週に使った重みも一緒に残す（あとで重みを変えても過去は変わらない）
            keep = {"week": out["week"], "period": out["period"], "weights": out["weights"], "sources": out["sources"],
                    "entries": [{k: e[k] for k in ("id", "key", "title", "artist", "rank", "points", "parts")} for e in out["entries"]]}
            (DATA / "ranking-history" / f"{out['week']}.json").write_text(json.dumps(keep, ensure_ascii=False, indent=1), encoding="utf-8")
            print("確定:", out["week"])
        for e in out["entries"][:10]:
            print(f"{e['rank']:>2} {e['points']:>8.1f}  {e['title']}／{e['artist']}  {e['parts']}")
