"""帳場（月ごとの分配帳）— 他のプロデューサーの作品を預かって売るための分配の決まり

nordw 2026-12-09「他のプロデューサの作品を委託されることも想定して収益分配を便利に設計しておく」

使い方:  python ledger/ledger.py          → data/ledger.json を書く（ページの「帳場」が読む）
         python ledger/ledger.py --check  → 決まりを確かめる

■ 三つの入り口、一つの帳面
  1. 直売所の売上  … 作品ごとに「権利の持ち分」（data/chokubai.json の rights）があり、
                      決済手数料を引いた額 × 持ち分 × その制作者の契約率（producers.json の contract.sales）を渡す。
                      残りが本陣の取り分。共作は持ち分を 0.5／0.5 のように書くだけで割れる。
  2. 会費の山      … 会費（帝国民）の member_pool_rate を山にして、その月の番付の点で制作者に山分け。
  3. 広告の山      … 提灯・袖看板・番組提供の ad_pool_rate を同じく番付の点で山分け。
  → 委託の制作者は「売れた分」だけでなく「街で聴かれた・話題になった分」も受け取れる。
    番付（ranking/rank.py）と同じ点を使うので、点の付け方を一つ直せば分配も揃って直る。

■ 払い方（Stripe の公式文書で確かめた範囲。2026-12-09）
  - 1回の購入を複数の制作者に割る → Connect の「支払いと送金を別にする方式（separate charges and transfers）」。
    購入ごとに制作者の数だけ送金を作り、同じ transfer_group で束ねる。
  - 月末の山分け → 同じ方式で、月末に制作者ごとに1本ずつ送金（支払いに紐づかない送金も作れる）。
    その時点で本陣の残高に送金額が残っている必要がある（足りないと送金が失敗し、自動では再送されない）。
  - 本陣（日本）から送れるのは日本の口座の制作者だけ（国をまたぐ送金は米英EEA加スイスの運営者だけ）。
  - 決済手数料はこの方式では本陣の残高から引かれる → ここでは pay_fee_rate で見込んで先に引いてから割る。
  未確認：月額課金（Stripe Billing）と Connect を組み合わせる際の細かい決まり、送金までの期限の有無。

■ 端数
  円未満は切り捨てて制作者に渡し、端数はすべて本陣に残す（合計が必ず売上と一致するように）。
"""
from __future__ import annotations

import argparse
import json
import math
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"


def load(p: Path):
    return json.loads(p.read_text(encoding="utf-8"))


def split_sales(sales, items, producers, fee_rate):
    """売上を制作者ごとに割る。返り値: {制作者: 円}, 本陣の取り分, 決済手数料, 明細"""
    rights = {it["title"]: it.get("rights") or [{"producer": "inka", "share": 1}] for it in items}
    out, lines = defaultdict(int), []
    gross = fee = house = 0
    for s in sales:
        g = s["price"] * s["qty"]
        f = round(g * fee_rate)
        net = g - f
        gross += g; fee += f
        r = rights.get(s["item"])
        if r is None:
            raise ValueError(f"権利の持ち分が無い作品: {s['item']}")
        if abs(sum(x["share"] for x in r) - 1) > 1e-9:
            raise ValueError(f"持ち分の合計が1でない: {s['item']}")
        paid = 0
        for x in r:
            p = producers[x["producer"]]
            yen = math.floor(net * x["share"] * p["contract"]["sales"])
            if p["kind"] == "本家":
                continue        # 本家の分は本陣の取り分として数える
            out[x["producer"]] += yen; paid += yen
            lines.append({"producer": x["producer"], "kind": "売上", "item": s["item"], "qty": s["qty"], "yen": yen})
        house += net - paid
    return dict(out), house, gross, fee, lines


def split_pool(amount, points, producers):
    """山を点の割合で割る（本家の分は本陣に残る）。返り値: {制作者: 円}, 本陣の取り分"""
    tot = sum(points.values())
    out, paid = {}, 0
    for pid, pt in points.items():
        if not tot or producers[pid]["kind"] == "本家" or not producers[pid]["contract"].get("pool"):
            continue
        out[pid] = math.floor(amount * pt / tot); paid += out[pid]
    return out, amount - paid


def build():
    rules = load(ROOT / "ledger" / "rules.json")
    producers = {p["id"]: p for p in load(DATA / "producers.json")["producers"]}
    items = load(DATA / "chokubai.json")["items"]
    month = load(DATA / "snap" / "ledger-sample.json")

    # 番付の点 → 制作者の点（今は番付の曲はすべて引火帝国。委託の曲が番付に入るまで見本の点を足す）
    points = defaultdict(float)
    rk = load(DATA / "ranking.json")
    owners = load(DATA / "owners.json")["owners"] if (DATA / "owners.json").exists() else {}
    for e in rk["entries"]:
        for x in owners.get(e["key"], [{"producer": "inka", "share": 1}]):
            points[x["producer"]] += e["points"] * x["share"]
    for pid, pt in (month.get("extra_points") or {}).items():
        points[pid] += pt

    sales, house_s, gross, fee, lines = split_sales(month["sales"], items, producers, rules["pay_fee_rate"])
    mpool = math.floor(month["membership_revenue"] * rules["member_pool_rate"])
    apool = math.floor(month["ad_revenue"] * rules["ad_pool_rate"])
    mem, house_m = split_pool(mpool, points, producers)
    ads, house_a = split_pool(apool, points, producers)

    rows = []
    for pid, p in producers.items():
        if p["kind"] == "本家":
            continue
        r = {"id": pid, "name": p["name"], "sample": p.get("sample", False), "contract": p["contract"], "payout": p["payout"],
             "sales": sales.get(pid, 0), "member": mem.get(pid, 0), "ads": ads.get(pid, 0), "points": round(points.get(pid, 0), 1)}
        r["total"] = r["sales"] + r["member"] + r["ads"]
        rows.append(r)
    house = {"sales": house_s, "member": month["membership_revenue"] - mpool + house_m, "ads": month["ad_revenue"] - apool + house_a}
    house["total"] = sum(house.values())
    income = gross - fee + month["membership_revenue"] + month["ad_revenue"]
    assert house["total"] + sum(r["total"] for r in rows) == income, "分配の合計が入金と合わない"
    return {
        "_note": "帳場（月ごとの分配帳）。ledger/ledger.py が書く。数字は見本（作り話）。決まりは ledger.py の先頭と ledger/rules.json。",
        "month": month["month"], "rules": rules,
        "income": {"sales_gross": gross, "pay_fee": fee, "membership": month["membership_revenue"], "ads": month["ad_revenue"], "total": income},
        "producers": rows, "house": house, "lines": lines,
    }


def check():
    prods = {"inka": {"kind": "本家", "contract": {"sales": 1, "pool": True}},
             "a": {"kind": "委託", "contract": {"sales": .8, "pool": True}},
             "b": {"kind": "委託", "contract": {"sales": .5, "pool": False}}}
    items = [{"title": "共作", "rights": [{"producer": "inka", "share": .5}, {"producer": "a", "share": .5}]},
             {"title": "単独", "rights": [{"producer": "b", "share": 1}]}]
    out, house, gross, fee, _ = split_sales([{"item": "共作", "price": 1000, "qty": 1}, {"item": "単独", "price": 1000, "qty": 1}], items, prods, 0.1)
    # 共作：900 の半分 450 × 0.8 = 360 が a。単独：900 × 0.5 = 450 が b。残りは本陣
    assert out == {"a": 360, "b": 450}, out
    assert house + sum(out.values()) == gross - fee == 1800
    pool, h = split_pool(1000, {"inka": 1, "a": 1, "b": 1}, prods)
    assert pool == {"a": 333} and h == 667, (pool, h)   # b は山分けに入らない契約、本家の分は本陣
    try:
        split_sales([{"item": "無い", "price": 1, "qty": 1}], items, prods, 0); raise AssertionError("権利の無い作品を通した")
    except ValueError:
        pass
    print("check ok")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    if ap.parse_args().check:
        check()
    else:
        out = build()
        (DATA / "ledger.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
        print("入金", out["income"])
        for r in out["producers"]:
            print(f"{r['name']}: 売上 {r['sales']} / 会費 {r['member']} / 広告 {r['ads']} = {r['total']}円  ({r['payout']})")
        print("本陣", out["house"])
