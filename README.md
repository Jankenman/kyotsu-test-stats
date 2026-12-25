# 共通テスト 偏差値・分布ナビ (`kyotsu-test-stats`)

大学入学共通テスト（2024〜2026年度・本試験）の科目別データから、入力した得点に対する **偏差値・上位比率・推定順位・5点刻みの得点分布・設問別正答率** を確認できる静的Webアプリです。

公開URL（GitHub Pages）: https://jankenman.github.io/kyotsu-test-stats/

## 主な機能

- **年度・科目の切り替え**：2024〜2026年度（本試験）の科目別データを収録（旧課程科目・英語以外の外国語・100点合算科目は除外し、基礎科目は50点満点の個別科目のみ）
- **偏差値・順位・指標の即時計算**
  - 偏差値（`50 + 10 × (得点 − 平均点) ÷ 標準偏差`）
  - 得点率・平均点との差
  - 上位比率（同点を含む累計）と推定順位（同点人数併記）
  - 9段階評価・5分値（F1〜F4）の位置表示
- **得点分布グラフ（5点刻み / SVG）**：自分の得点帯ハイライト、平均点破線、F1〜F4補助線、棒タップ／ホバーでの詳細確認、5分値・9段階評価一覧
- **設問別正答率**：大問ごとの集計と設問別バー表示（`大問順` / `正答率が低い順` / `正答率が高い順`）
- **スマホ対応・状態保存**：モバイルファーストのレスポンシブUI、OS設定連動のライト／ダークモード、入力値・選択科目の `localStorage` 自動保存

## ディレクトリ構成

```text
.
├── index.html          # アプリ本体（ビルド不要の静的HTML）
├── style.css           # スタイルシート
├── app.js              # 計算ロジック・SVGグラフ描画・UI制御
├── .nojekyll           # GitHub Pages 用設定
├── data/
│   ├── manifest.json   # 年度一覧メタデータ
│   ├── 2024.json       # 2024年度（変換済みUTF-8 JSON）
│   ├── 2025.json       # 2025年度
│   ├── 2026.json       # 2026年度
│   └── raw/            # 元データ（Shift_JIS / CP932 CSV）
│       ├── 2024_distribution.csv
│       ├── 2024_accuracy.csv
│       ├── 2025_distribution.csv
│       ├── 2025_accuracy.csv
│       ├── 2026_distribution.csv
│       └── 2026_accuracy.csv
└── scripts/
    └── convert.py      # data/raw/*.csv → data/*.json 変換スクリプト
```

## ローカルでの確認方法

`fetch()` で JSON を読み込むため、簡易 HTTP サーバー経由でアクセスしてください。

```bash
python -m http.server 8765
```

ブラウザで `http://localhost:8765/` を開きます。

## データの更新・年度追加方法

1. `data/raw/` に以下の名前で Shift_JIS（CP932）の CSV ペアを配置します。
   - `YYYY_distribution.csv`（成績分布図）
   - `YYYY_accuracy.csv`（設問別得点率及び正答率）
2. 変換スクリプトを実行します（Python 標準ライブラリのみ使用）。

```bash
python scripts/convert.py
```

`data/YYYY.json` と `data/manifest.json` が自動更新されます。

> **データ補正について**：`scripts/convert.py` では、Excel の自動変換により日付化された一部の解答番号（例：`2026_accuracy.csv` の `7月8日` → `7-8`）の復元や、数学・情報の半角カタカナ解答番号の全角化を自動で行っています。

## データ出典

大学入試センター公表の本試験「成績分布図」「設問別得点率及び正答率」をもとに作成しています。
