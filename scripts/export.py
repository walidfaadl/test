#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
export.py — المرحلة 3 من خط المعالجة.

يحسّن وسم الوقائع (other → واقعة عند احتواء مصطلحات إضافية)، يحدّد "أبرز اليوم"،
ثم يصدّر ملف JSON لكل شهر + manifest.json للواجهة.
"""

import os
import re
import sys
import json
import math
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
IN = os.path.join(HERE, "doc.pkl")
OUT_DIR = os.path.join(ROOT, "site", "data")

CHANNEL = "شبكة قدس الإخبارية"
USERNAME = "QudsN"

# مصطلحات ترقية "other" إلى واقعة (e)
UPGRADE_TERMS = [
    "التحام", "تدمير", "معركة", "رتل", "اليه", "دبابة", "مدرعة", "كمين",
    "قذيفة", "عبوة", "هجوم", "اسقط", "صاروخ", "صواري", "اطلاق", "رشقة",
    "قذائف", "ارتقى", "ارتقي", "انتشال", "جثامين", "عدوان", "غارة", "قصف",
    "نزوح", "قتلى", "مقتل", "دمار", "مداهمة", "حصار", "تجويع", "القسام",
    "السرايا", "جرحى",
]

# نطبّع مصطلحات الترقية بنفس منطق pipeline.norm (مبسّط: توحيد الألف/الياء/التاء)
def _norm_term(t):
    t = re.sub(r"[إأآاٱ]", "ا", t)
    t = t.replace("ى", "ي").replace("ئ", "ي").replace("ؤ", "و").replace("ة", "ه")
    return t

_UP_NORM = sorted({_norm_term(x) for x in UPGRADE_TERMS}, key=len, reverse=True)
_UP_RE = re.compile("|".join(re.escape(x) for x in _UP_NORM))


# خرائط أنواع الوسائط إلى العربية
MEDIA_AR = {
    "photo": "صورة", "image": "صورة", "picture": "صورة",
    "video": "فيديو", "animation": "فيديو", "gif": "فيديو",
    "document": "ملف", "file": "ملف",
    "audio": "صوت", "voice": "تسجيل صوتي",
    "webpage": "رابط", "url": "رابط", "link": "رابط",
    "poll": "استطلاع",
    "sticker": "ملصق",
    "text": "نص", "": "نص", "none": "نص", "nan": "نص",
}


def media_ar(v) -> str:
    if v is None or (isinstance(v, float) and math.isnan(v)):
        return "نص"
    key = str(v).strip().lower()
    if key in MEDIA_AR:
        return MEDIA_AR[key]
    # قد يحتوي عدة أنواع مفصولة
    for token, ar in MEDIA_AR.items():
        if token and token in key:
            return ar
    return "نص"


def final_cat(row) -> str:
    """e = واقعة ميدانية، o = أخرى."""
    if row["cat"] == "event":
        return "e"
    if _UP_RE.search(row["ntext"]):
        return "e"
    return "o"


def jnum(x):
    try:
        v = float(x)
        if math.isnan(v):
            return 0
        return int(v)
    except (TypeError, ValueError):
        return 0


def main():
    if not os.path.exists(IN):
        sys.exit("✗ شغّل dedup.py أولاً (مفقود: %s)" % IN)

    os.makedirs(OUT_DIR, exist_ok=True)
    df = pd.read_pickle(IN).copy()

    print("• ترقية وسم الوقائع…", flush=True)
    df["c"] = df.apply(final_cat, axis=1)

    # معرّف عنقود رقمي مستقر (حسب أول ظهور بترتيب اليوم ثم score)
    df = df.sort_values(["day", "score"], ascending=[True, False]).reset_index(drop=True)
    cl_ids = {}
    next_id = [0]
    def cl_num(c):
        if c not in cl_ids:
            cl_ids[c] = next_id[0]
            next_id[0] += 1
        return cl_ids[c]
    df["cl"] = df["cluster"].map(cl_num)

    # أبرز اليوم: الممثّل الأعلى score في كل يوم
    df["top"] = 0
    reps = df[df["rep"] == 1]
    top_idx = reps.sort_values("score", ascending=False).groupby("day").head(1).index
    df.loc[top_idx, "top"] = 1

    # الوقت والشهر
    df["dt"] = df["day"]
    df["tm"] = df["date_utc"].dt.strftime("%H:%M")
    df["month"] = df["date_utc"].dt.strftime("%Y-%m")

    # بناء السجلات المختصرة
    print("• بناء السجلات وتصدير الشهور…", flush=True)
    months_meta = []
    total = len(df)
    total_events = int((df["c"] == "e").sum())
    total_reps = int(df["rep"].sum())

    for month in sorted(df["month"].unique()):
        sub = df[df["month"] == month].sort_values(["day", "date_utc"])
        records = []
        for _, r in sub.iterrows():
            records.append({
                "id": jnum(r.get("msg_id")),
                "dt": r["dt"],
                "tm": r["tm"] if isinstance(r["tm"], str) else "",
                "tx": str(r.get("text") or "").strip(),
                "c": r["c"],
                "md": media_ar(r.get("media_type")),
                "v": jnum(r.get("views")),
                "f": jnum(r.get("forwards")),
                "rx": jnum(r.get("reactions_sum")),
                "rc": jnum(r.get("replies_count")),
                "rep": int(r["rep"]),
                "dup": jnum(r.get("dup")),
                "cl": int(r["cl"]),
                "top": int(r["top"]),
            })
        path = os.path.join(OUT_DIR, "%s.json" % month)
        with open(path, "w", encoding="utf-8") as f:
            json.dump(records, f, ensure_ascii=False, separators=(",", ":"))
        months_meta.append({
            "month": month,
            "count": len(sub),
            "events": int((sub["c"] == "e").sum()),
            "reps": int(sub["rep"].sum()),
            "days": int(sub["day"].nunique()),
        })
        print("  %s : %d سجل (%d واقعة، %d ممثل)" %
              (month, len(sub), months_meta[-1]["events"], months_meta[-1]["reps"]))

    start = df["day"].min()
    end = df["day"].max()
    manifest = {
        "channel": CHANNEL,
        "username": USERNAME,
        "total": total,
        "reps": total_reps,
        "events": total_events,
        "days": int(df["day"].nunique()),
        "start": start,
        "end": end,
        "months": months_meta,
    }
    with open(os.path.join(OUT_DIR, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=1)

    print("✓ تم التصدير:", len(months_meta), "ملف شهري + manifest.json")
    print("  الإجمالي:", total, "| ممثلون:", total_reps, "| وقائع:", total_events,
          "| أيام:", manifest["days"], "| من", start, "إلى", end)


if __name__ == "__main__":
    main()
