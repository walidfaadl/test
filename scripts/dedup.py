#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
dedup.py — المرحلة 2 من خط المعالجة.

يأخذ المتن التوثيقي (كل شيء عدا political)، يحسب درجة مركّبة لكل منشور،
ثم يجمّع المنشورات شبه‑المتطابقة داخل كل يوم في عناقيد (greedy + rapidfuzz)،
ويحفظ الناتج في doc.pkl.
"""

import os
import sys
import numpy as np
import pandas as pd
from rapidfuzz import fuzz, process

HERE = os.path.dirname(os.path.abspath(__file__))
IN = os.path.join(HERE, "gaza.pkl")
OUT = os.path.join(HERE, "doc.pkl")

THRESH = 84          # عتبة token_set_ratio للإلحاق بعنقود
MIN_LEN = 8          # نص أقصر من هذا الطول = عنقود مستقل


def composite_score(df: pd.DataFrame) -> pd.Series:
    """درجة مركّبة من الرتب المئوية للتفاعل."""
    def pr(col):
        if col in df.columns:
            s = pd.to_numeric(df[col], errors="coerce").fillna(0)
        else:
            s = pd.Series(0, index=df.index)
        return s.rank(pct=True, method="average")

    return (pr("forwards") * 0.45
            + pr("views") * 0.30
            + pr("reactions_sum") * 0.20
            + pr("replies_count") * 0.05)


def cluster_day(sub: pd.DataFrame) -> pd.DataFrame:
    """تجميع greedy داخل يوم واحد، مرتّباً بالـ score تنازلياً.

    يضيف عمودين: cluster (معرّف العنقود) و rep (1 للممثّل، 0 للعضو).
    """
    sub = sub.sort_values("score", ascending=False).copy()
    reps_idx = []          # فهارس صفوف الممثّلين
    reps_text = []         # نصوص الممثّلين المطبّعة (موازية لـ reps_idx)
    cl_of = {}             # idx -> cluster_id (= idx الممثّل)

    texts = sub["ntext"].tolist()
    idxs = sub.index.tolist()

    for idx, ntext in zip(idxs, texts):
        if len(ntext) < MIN_LEN:
            # نص قصير جداً: عنقود مستقل دائماً
            reps_idx.append(idx)
            reps_text.append(ntext)
            cl_of[idx] = idx
            continue

        if reps_text:
            # أفضل تطابق مع ممثّلي العناقيد القائمة
            match = process.extractOne(
                ntext, reps_text, scorer=fuzz.token_set_ratio, score_cutoff=THRESH
            )
        else:
            match = None

        if match is not None:
            rep_pos = match[2]
            cl_of[idx] = reps_idx[rep_pos]
        else:
            reps_idx.append(idx)
            reps_text.append(ntext)
            cl_of[idx] = idx

    sub["cluster"] = [cl_of[i] for i in sub.index]
    sub["rep"] = (sub.index == sub["cluster"]).astype(int)
    # حجم العنقود
    sizes = sub.groupby("cluster")["cluster"].transform("size")
    sub["dup"] = sizes
    return sub


def main():
    if not os.path.exists(IN):
        sys.exit("✗ شغّل pipeline.py أولاً (مفقود: %s)" % IN)

    df = pd.read_pickle(IN)
    print("• المتن قبل استبعاد political:", len(df))

    doc = df[df["cat"] != "political"].copy()
    print("• المتن التوثيقي (عدا political):", len(doc))

    print("• حساب الدرجة المركّبة…", flush=True)
    doc["score"] = composite_score(doc)

    print("• التجميع داخل كل يوم (greedy + rapidfuzz)…", flush=True)
    days = sorted(doc["day"].unique())
    out_parts = []
    for i, day in enumerate(days, 1):
        sub = doc[doc["day"] == day]
        out_parts.append(cluster_day(sub))
        if i % 50 == 0 or i == len(days):
            print("  %4d/%d يوم" % (i, len(days)), end="\r", flush=True)
    print()

    res = pd.concat(out_parts).sort_values(["day", "score"], ascending=[True, False])

    n_records = len(res)
    n_reps = int(res["rep"].sum())
    print("✓ سجلات توثيقية:", n_records, "| أحداث فريدة (ممثلون):", n_reps,
          "| أيام:", res["day"].nunique())

    res.to_pickle(OUT)
    print("✓ حُفظ:", OUT)


if __name__ == "__main__":
    main()
