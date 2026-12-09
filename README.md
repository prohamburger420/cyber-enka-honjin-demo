# サイバー演歌 本陣（提案デモ）

引火帝国／サイバー演歌のファンダムポータルの試作。プロハンさんへの説明用。

- 静的サイト（HTML/CSS/JS だけ）。GitHub Pages で配信
- 周波数ダイヤルが移動の仕組み（100.8 放送局 → 101.3 瓦版 → 102.5 映写小屋 → 103.7 魂直売所 → 104.2 遊技場 → 105.9 入国管理局 → 106.6 提灯通り）
- `data/ugoki.json`（最近の動き）は、こずえの朝番組 `v2/news.py` と同じ鍵 `{title, link, date, lane, source}`。片方で集めた情報をもう片方でそのまま読む
- `data/chokubai.json`（魂直売所）は自前で売る前提の品書き。値段は案
- 課金（Stripe）・会員・広告は見た目だけ。本物のお金は動かない
- `?debug` を付けると操作ログ（端末内の localStorage のみ）が見える

## 2026-12-09 作り直し
- 後ろにずっと「祭馬町 こぶし銀座三丁目」の夜の商店街（CSS 3D）。スクロールで奥へ歩く。中身は箱でなく物（8トラ・自販機・番付・木札・提灯・大福帳）
- ラジオは 8トラを差すと受信。チャット欄も埋め込む。チャットの言葉で街が変わる（こぶし→揺れる／8888→提灯と紙吹雪／祝→花火／曲名→その8トラが光る／おひねり→銭）。本番は中継が書き出すチャットの JSON を `CHAT_URL` で読む。いまはサンプルの書き込み
- 下の帯は周波数をやめて「町内案内」（店の名前）
- **サイバー演歌番付**：`python ranking/rank.py`（`--check` で自己確認）→ `data/ranking.json`。所ごとの持ち点（`ranking/weights.json`）を量の割合で山分け。YouTube は実データ（写しは `data/snap/youtube/`、7日後から週の増分）、ほかは `data/snap/sample.json` の見本。チャットは番組の `chat_collect.py` の出力をそのまま `data/snap/chat/` に置けば数える
- **帳場（委託と分配）**：`python ledger/ledger.py`（`--check`）→ `data/ledger.json`。作品ごとの権利の持ち分（`data/chokubai.json` の rights）× 制作者の契約（`data/producers.json`）＋会費と広告の山を番付の点で山分け。決まりは `ledger/rules.json`。見本の制作者2者は架空

## 2026-12-09 夜 「三年もつ」見直し
- 方針は **DESIGN.md**（決まり6つ・外に頼っている所・見本の一覧・外したものの記録）
- 背景をプロハンさんのゲームの背景画に（itch.io の公開ビルドを直接参照。本番は預かって自前で置く）
- 読む字は紙・木・漆の面に載せる。色は墨・生成り・朱・金。ドット字は機械の表示だけ
- 案内係（右下の「案内」。`?guide` を付けた URL で最初から開く）：大事な点を8枚で回る＋よくある質問
- リクエスト札（お金を払ってラジオで曲をかける・見本）。送出への載せ方は `app.js` のコメント
- 番付の歴史：`python ranking/rank.py --confirm --day 日付` で `data/ranking-history/` に週ごとに残る
- セクションの名前を周波数から意味のある名前に（#housou #kawaraban #eisha #chokubai #yugi #nyukoku #chochin #chouba）
