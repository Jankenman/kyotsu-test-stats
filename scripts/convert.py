"""共通テスト成績分布図CSVと設問別正答率CSVを UTF-8 JSON に変換するスクリプト。

使い方:
    python scripts/convert.py

data/raw/ 以下にある YYYY_distribution.csv / YYYY_accuracy.csv のペアを自動検出し、
data/YYYY.json と data/manifest.json へ出力します。
外部パッケージは不要（Python 標準ライブラリのみ）です。
"""

from __future__ import annotations

import csv
import json
import re
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"
RAW_DIR = DATA_DIR / "raw"

EXCLUDED_SUBJECTS = {
    "ドイツ語",
    "フランス語",
    "中国語",
    "韓国語",
    # 2025年度以降の100点満点合算科目（50点満点の個別科目のみを残す）
    "地理総合／歴史総合／公共",
    "物理基礎／化学基礎／生物基礎／地学基礎",
}

CATEGORY_LABELS = {
    "国　語": "国語",
    "国語": "国語",
    "地理歴史": "地理歴史",
    "公民": "公民",
    "地理総合／歴史総合／公共": "地歴・公民（基礎）",
    "数学①": "数学①",
    "数学②": "数学②",
    "理科①": "理科基礎",
    "物理基礎／化学基礎／生物基礎／地学基礎": "理科基礎",
    "理科②": "理科",
    "理科": "理科",
    "英語（リーディング）": "英語",
    "リスニング": "英語",
    "外国語": "外国語",
    "情報": "情報",
}

ERA_LABELS = {
    2024: "令和6年度",
    2025: "令和7年度",
    2026: "令和8年度",
}

HALF_TO_FULL_KANA = str.maketrans(
    "ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜｦﾝｧｨｩｪｫｯｬｭｮｰ",
    "アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲンァィゥェォッャュョー",
)


def is_excluded(subject_name: str) -> bool:
    return subject_name.startswith("旧") or subject_name in EXCLUDED_SUBJECTS


def normalize_answer_no(raw: str) -> str:
    text = raw.strip()
    # Excel による自動日付変換（例: 7-8 -> 7月8日）を復元
    m = re.match(r"^(\d+)月(\d+)日$", text)
    if m:
        return f"{m.group(1)}-{m.group(2)}"
    return text.translate(HALF_TO_FULL_KANA)


def parse_stage_range(text: str) -> tuple[int, int] | None:
    cleaned = text.strip().replace("～", "~").replace("－", "-")
    if not cleaned:
        return None
    if "~" in cleaned:
        left, right = cleaned.split("~", 1)
        return int(left), int(right)
    val = int(cleaned)
    return val, val


def to_float(value: str) -> float | None:
    s = value.strip()
    if not s or s == "-":
        return None
    return float(s)


def to_int(value: str) -> int | None:
    s = value.strip()
    if not s or s == "-":
        return None
    return int(s)


def era_label(year: int) -> str:
    if year in ERA_LABELS:
        return ERA_LABELS[year]
    if year >= 2019:
        return f"令和{year - 2018}年度"
    return f"{year}年度"


def parse_distribution_csv(path: Path) -> list[dict[str, Any]]:
    with path.open(encoding="cp932", newline="") as f:
        rows = list(csv.reader(f))

    subjects: list[dict[str, Any]] = []
    current_category = ""
    i = 0
    while i < len(rows):
        row = rows[i]
        if not row:
            i += 1
            continue

        if row[0] == "教科名" and i + 1 < len(rows):
            raw_cat = rows[i + 1][0].strip()
            current_category = CATEGORY_LABELS.get(raw_cat, raw_cat)
            i += 2
            continue

        if row[0] == "科目名" and i + 1 < len(rows):
            info = rows[i + 1]
            name = info[0].strip()
            if is_excluded(name):
                i += 2
                continue

            max_score = int(info[1])
            highest = int(info[2])
            lowest = int(info[3])
            mean = float(info[4])
            sd = float(info[5])
            count = int(info[6])
            score_rate = float(info[7])
            quintiles = [int(info[k]) for k in range(8, 12)]

            stage_ranges: list[tuple[int, int] | None] = []
            for k in range(12, 21):
                stage_ranges.append(parse_stage_range(info[k]))

            stages: list[dict[str, Any]] = []
            dist = [0] * (max_score + 1)

            j = i + 2
            # 「点数,人数,比率（％）」ヘッダーをスキップ
            if j < len(rows) and rows[j] and rows[j][0] == "点数":
                j += 1

            while j < len(rows):
                drow = rows[j]
                if not drow or not drow[0].strip():
                    j += 1
                    continue
                head = drow[0].strip()
                if head.startswith("令和") or head in ("教科名", "科目名"):
                    break
                m_stage = re.match(r"^([１-９1-9])段階$", head)
                if m_stage:
                    stage_num = int(m_stage.group(1).translate(str.maketrans("１２３４５６７８９", "123456789")))
                    sr = stage_ranges[stage_num - 1]
                    if sr is None:
                        stages.append(
                            {
                                "stage": stage_num,
                                "min": None,
                                "max": None,
                                "count": int(drow[1]),
                                "ratio": round(float(drow[2]), 4),
                            }
                        )
                    else:
                        s_min, s_max = sr
                        stages.append(
                            {
                                "stage": stage_num,
                                "min": s_min,
                                "max": s_max,
                                "count": int(drow[1]),
                                "ratio": round(float(drow[2]), 4),
                            }
                        )
                    j += 1
                    continue
                if head.isdigit():
                    score = int(head)
                    if 0 <= score <= max_score:
                        dist[score] = int(drow[1])
                j += 1

            dist_sum = sum(dist)
            if dist_sum != count:
                print(f"[WARN] {path.name} / {name}: sum(dist)={dist_sum} != count={count}")

            subjects.append(
                {
                    "id": name,
                    "name": name,
                    "category": current_category,
                    "maxScore": max_score,
                    "highest": highest,
                    "lowest": lowest,
                    "mean": mean,
                    "sd": sd,
                    "count": count,
                    "scoreRate": score_rate,
                    "quintiles": quintiles,
                    "stages": stages,
                    "dist": dist,
                }
            )
            i = j
            continue

        i += 1

    return subjects


def parse_accuracy_csv(path: Path) -> dict[str, dict[str, Any]]:
    with path.open(encoding="cp932", newline="") as f:
        rows = list(csv.reader(f))

    result: dict[str, dict[str, Any]] = {}
    current_subject: str | None = None
    overall_accuracy: float | None = None
    total_avg: float | None = None
    sections_map: dict[int, dict[str, Any]] = {}
    section_order: list[int] = []
    restored_dates: list[str] = []

    def flush() -> None:
        nonlocal current_subject, overall_accuracy, total_avg, sections_map, section_order
        if current_subject and not is_excluded(current_subject):
            result[current_subject] = {
                "overallAccuracy": overall_accuracy,
                "totalAvg": total_avg,
                "sections": [sections_map[n] for n in section_order],
            }
        current_subject = None
        overall_accuracy = None
        total_avg = None
        sections_map = {}
        section_order = []

    for row in rows:
        if not row or not any(cell.strip() for cell in row):
            continue
        first = row[0].strip()

        if first.startswith("問題区分＝"):
            flush()
            for cell in row:
                c = cell.strip()
                if c.startswith("平均正答率＝"):
                    overall_accuracy = to_float(c.split("＝", 1)[1])
            continue

        if first.startswith("科目＝"):
            current_subject = first.split("＝", 1)[1].strip()
            for cell in row:
                c = cell.strip()
                if c.startswith("総平均点＝"):
                    total_avg = to_float(c.split("＝", 1)[1])
            continue

        if first.startswith("***") or first == "大問":
            continue

        if current_subject and not is_excluded(current_subject) and first.isdigit() and len(row) >= 6:
            dai = int(first)
            raw_ans = row[1].strip()
            if dai not in sections_map:
                sections_map[dai] = {
                    "number": dai,
                    "avg": None,
                    "maxPoints": None,
                    "scoreRate": None,
                    "accuracyRate": None,
                    "items": [],
                }
                section_order.append(dai)

            sec = sections_map[dai]
            avg = to_float(row[2])
            max_pts = to_int(row[3])
            score_rate = to_float(row[4])
            accuracy_rate = to_float(row[5])

            if raw_ans == "合計":
                sec["avg"] = avg
                sec["maxPoints"] = max_pts
                sec["scoreRate"] = score_rate
                sec["accuracyRate"] = accuracy_rate
            else:
                ans = normalize_answer_no(raw_ans)
                if "月" in raw_ans and "日" in raw_ans:
                    restored_dates.append(f"{current_subject} 第{dai}問: {raw_ans} -> {ans}")
                sec["items"].append(
                    {
                        "no": ans,
                        "avg": avg,
                        "maxPoints": max_pts,
                        "scoreRate": score_rate,
                        "accuracyRate": accuracy_rate,
                    }
                )

    flush()
    for msg in restored_dates:
        print(f"[INFO] {path.name} restored Excel date: {msg}")
    return result


def main() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if not RAW_DIR.exists():
        raise SystemExit(f"{RAW_DIR} が見つかりません。")

    years = sorted(
        int(m.group(1))
        for p in RAW_DIR.glob("*_distribution.csv")
        if (m := re.fullmatch(r"(\d{4})_distribution", p.stem))
        and (RAW_DIR / f"{m.group(1)}_accuracy.csv").exists()
    )
    if not years:
        raise SystemExit("data/raw/ に YYYY_distribution.csv と YYYY_accuracy.csv のペアが見つかりません。")

    manifest_years: list[dict[str, Any]] = []

    for year in years:
        dist_path = RAW_DIR / f"{year}_distribution.csv"
        acc_path = RAW_DIR / f"{year}_accuracy.csv"

        subjects = parse_distribution_csv(dist_path)
        acc_map = parse_accuracy_csv(acc_path)

        matched = 0
        for subj in subjects:
            acc = acc_map.get(subj["name"])
            if acc is None:
                print(f"[WARN] {year}: no accuracy data for {subj['name']}")
                subj["questions"] = None
            else:
                subj["questions"] = acc
                matched += 1

        extra_acc = set(acc_map.keys()) - {s["name"] for s in subjects}
        for name in sorted(extra_acc):
            print(f"[WARN] {year}: accuracy data without distribution: {name}")

        out_file = DATA_DIR / f"{year}.json"
        payload = {
            "year": year,
            "label": era_label(year),
            "subjects": subjects,
        }
        out_file.write_text(
            json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
        size_kb = out_file.stat().st_size / 1024
        print(f"[OK] {out_file.name}: {len(subjects)} subjects (matched {matched}), {size_kb:.1f} KB")

        manifest_years.append(
            {
                "year": year,
                "label": era_label(year),
                "file": f"data/{year}.json",
                "subjectCount": len(subjects),
            }
        )

    manifest_path = DATA_DIR / "manifest.json"
    manifest = {
        "years": sorted(manifest_years, key=lambda x: x["year"], reverse=True),
    }
    manifest_path.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(f"[OK] {manifest_path.name}: {len(manifest_years)} years")


if __name__ == "__main__":
    main()
