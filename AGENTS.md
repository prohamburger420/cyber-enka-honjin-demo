# AGENTS.md — このリポジトリで作業する AI への決まり

サイバー演歌 本陣（引火帝国のファンの場所）の**提案デモ**。プロハンさんに見せて決めてもらうための試作で、本物のお金・会員・広告は動かない。
くわしい経緯と残りの仕事は **HIKITSUGI.md**、見た目と作りの決まりは **DESIGN.md**。作業の前に両方読むこと。

## 動かし方
- 組み立て工程なし。素の HTML・CSS・JavaScript と JSON だけ（`index.html` `style.css` `app.js` `data/*.json`）
- 手元で見る：`python -m http.server 8765 --bind 127.0.0.1` → http://127.0.0.1:8765/
- 公開：`main` に push すると GitHub Pages に出る（https://abolabo84-dev.github.io/cyber-enka-honjin-demo/）
- **`style.css` か `app.js` を変えたら、`index.html` の `?v=数字` を1つ上げる**（上げないと古いものが読まれる）
- URL に `?debug` で操作ログ（端末の localStorage だけ。外へは送らない）、`?guide` で案内係が最初から開く

## 確かめ方
- `python ranking/rank.py --check` と `python ledger/ledger.py --check`（計算の決まりの自己確認）
- `cd guide-server && npm test`（案内係の裏口の入口の決まり）
- 見た目を変えたら **PC と スマホ幅 390px の両方で見る**。390px で横にはみ出さないこと（`document.documentElement.scrollWidth <= 390`）
- 読む字は小さくしない。「見づらい」と言われたら、その1か所でなく同じ大きさのもの全部を見直す

## してはいけないこと
- **鍵・パスワード・トークンをこのリポジトリに入れない。** リポジトリは公開。YouTube の API キーなど番組の鍵もページ側に出さない
- **会費の段ごとの部屋を、表の札や説明文に書かない**（決まり：入国した人にだけ見せる）。ただしリポジトリが公開なので、コードを読めば分かることは承知のうえ
- 案内係の AI の裏口（`guide-server/`）を勝手に開けない・上げ直さない。料金の払い方が決まるまで閉じておく決まり（理由は `guide-server/README.md`）
- 局の RadioDJ の表に書きこむ試し（`radio/KYOKU_DE_TAMESU.md` の手順2）は、放送に曲が入る。人が決めてから
- 見本の数字を本物のように書かない。見本は画面にも「見本」と出す
- ネオン色・電飾・メッキは番付のデコトラだけ。ほかの部品に広げない（DESIGN.md 決まり1）

## 書き方
- 文言は日本語。こずえの言葉づかいは「言葉は姐御、喋りは愛嬌」（あたし、〜のよ／〜わね）
- コメントには「なぜそうしたか」と「誰がいつ決めたか」を残す（例：`nordw 2026-12-09「…」`）
- 決まり（番付の重み、取り分の率）はコードに書かず設定ファイル（`ranking/weights.json` `ledger/rules.json`）に置き、変えた日を `_note` に残す
