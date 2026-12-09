# 局の機械（RadioDJ）で確かめたいこと

2026-12-09 作成。本陣（ファンの場所）とラジオをつなぐために、局の機械でしか分からないことを三つ確かめたい。
1と2は**読むだけ**。3だけ、放送に1曲入る試し。

| | やりたいこと | 局の機械でやること |
|---|---|---|
| 1 | ラジオでかかった回数を、サイバー演歌番付に入れる | 履歴（history 表）を読む |
| 2 | リクエストできる曲を、局の曲棚と同じにする | 曲棚（songs 表）を読む |
| 3 | お金を払ったリクエストを「すぐ」かける | リクエスト（requests 表）に1行入れて、かかるか見る |

## なぜ先に形を見るのか
RadioDJ の表の作り（CREATE TABLE）は、ネットのどこにも載っていなかった。分かったのは、
フォーラムに貼られた手順の中に出てくる**列の名前だけ**で、版によって列が違う
（例：history の `trackID` は新しい版にだけある）。なので、道具を書く前に本物の形を見たい。

## 手順0　表の形を見る（読むだけ）
RadioDJ のデータベースにつないで、次を打って、結果をそのまま貼ってほしい。

```sql
SHOW CREATE TABLE history;
SHOW CREATE TABLE songs;
SHOW CREATE TABLE requests;
SHOW CREATE TABLE subcategory;
SHOW CREATE TABLE category;
SELECT COUNT(*), MIN(date_played), MAX(date_played) FROM history;
```

あわせて、RadioDJ の設定の **「Keep History For?」（履歴を何日残すか）** の値を教えてほしい。
履歴はこの日数で自動的に消える。消える前に写しを取らないと、番付の記録が残らない。

## 手順1　写しを取る（読むだけ・下書き）
手順0の結果を見てから確定する。いま分かっている列の名前で書くとこうなる。

```sql
-- 1. かかった曲（直近8日分）
SELECT date_played, artist, title, song_type
FROM history
WHERE date_played >= NOW() - INTERVAL 8 DAY
ORDER BY date_played;

-- 2. リクエストできる曲（有効・音楽・期間内）
SELECT ID, artist, title
FROM songs
WHERE enabled = 1 AND song_type = 0
  AND start_date <= NOW() AND (end_date >= NOW() OR end_date = '2002-01-01 00:00:01')
ORDER BY artist, title;
```

気をつける点：
- 朝の番組のパーツ（kozue_asa）が `song_type=0`・`id_subcat=0` で曲棚に入っている（2026-09-18 に局で確認済み）。
  リクエストの一覧からは外す条件が要る（`id_subcat <> 0` で外せるかは手順0のあとで決める）。
- `end_date = '2002-01-01 00:00:01'` が「期限なし」の印、というのは古い版（1.7系）の話。2系でも同じかは未確認。
- 本陣が受け取る形は決めてある。この形のファイルが届けば、番付とリクエストの一覧に入る。
  - かかった曲 → `data/snap/radio/日付.json` ＝ `{"plays":[{"ts":"2026-12-08T10:03:00","artist":"…","title":"…"}]}`
  - 曲棚 → `data/radio-library.json` ＝ `{"status":"実データ","made":"2026-12-09T06:00","songs":[{"id":123,"artist":"…","title":"…"}]}`
- 運ぶ道は、朝の番組と同じ rclone を想定（未確認・これから決める）。

## 手順2　「すぐかける」道の試し（放送に1曲入る）
確かめたいのは一点：**外から requests 表に1行入れたら、RadioDJ が拾ってかけるか。**
フォーラムを調べても、はっきり「かかった」という報告は見つからなかった。

先に見ておくこと：
- Requests のプラグインが入っているか（最初は無効の置き場に入っていて、自分で有効の置き場に移す作りらしい）
- ローテーションに「Track From Requests」があるか、イベントに「Load requests」があるか
- プラグインの「Auto Add」「Auto Refresh」が入か切か（再起動で Auto Refresh が切に戻る、という報告あり）

試し（静かな時間に。かけてよい曲の ID を1つ決めて）：

```sql
INSERT INTO requests (songID, username, userIP, message, requested, played)
VALUES (かける曲のID, '本陣テスト', '127.0.0.1', 'テスト', NOW(), 0);
```

見ること・控えること：
1. 入れた時刻
2. RadioDJ のリクエストの欄に出たか、出たなら何秒後か
3. 実際にかかったか、かかったなら何分後か（どの仕組みで入ったか：ローテーション／イベント／Auto Add）
4. かかったあと `SELECT * FROM requests ORDER BY ID DESC LIMIT 3;` で `played` が 1 になったか

かからなかったときの片づけ：

```sql
UPDATE requests SET played = 1 WHERE username = '本陣テスト';
```

注意：
- この表は取り消し（ROLLBACK）が効かない作りの可能性が高い。入れる行は1行だけにする。
- 直前にかかった曲・同じ歌手の曲は、繰り返し防止の決まりで弾かれるらしい。しばらくかかっていない曲で試す。
- 列の名前は古い手順からの写し。手順0で形が違っていたら、この INSERT は打たずに知らせてほしい。

## かからなかった場合
確実な道がある。朝の番組と同じ「時刻つきの曲順ファイル（M3U）をイベントで先頭に読ませる」やり方で、
**毎時のリクエスト枠**にまとめる。こずえが名前とひと言を読んでから曲をかける形も、いまの台本作りでできる。

## 調べた元（2026-12-09）
- 履歴に書きこむ手順（列の名前、日数で消す処理）：https://www.radiodj.ro/community/index.php?topic=16162.0
- 古い版の手順（trackID が無い）：https://www.radiodj.ro/community/index.php?topic=9650.0
- 曲の種類の番号（0＝音楽）：https://www.radiodj.ro/tutorials/track-types-in-radiodj.html
- 有効な曲の条件（期間つき）：https://www.radiodj.ro/community/index.php?topic=6658.0
- requests の `played`（0＝まだ）：https://www.radiodj.ro/community/index.php?topic=2747.0
- プラグインは最初は無効・イベントから読める：https://www.radiodj.ro/community/index.php?topic=14802.0
- Auto Add / Auto Refresh のふるまい：https://www.radiodj.ro/community/index.php?topic=10028.0
