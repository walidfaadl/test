#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
pipeline.py — المرحلة 1 من خط المعالجة.

يقرأ أرشيف منشورات قناة "شبكة قدس الإخبارية" (@QudsN) من ملف الإكسل،
يطبّع النص عربياً، يفلتر جغرافياً على قطاع غزة، ثم يصنّف كل منشور
(واقعة ميدانية / موقف سياسي / أخرى)، ويحفظ الناتج في gaza.pkl.
"""

import os
import re
import sys
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
XLSX = os.path.join(ROOT, "data_raw", "QudsTeleDrive.xlsx")
SHEET = "Scraped Data"
OUT = os.path.join(HERE, "gaza.pkl")

# ───────────────────────── التطبيع العربي ─────────────────────────

# نطاق الإيموجي والرموز التكميلية
_EMOJI = re.compile(
    "["
    "\U0001F300-\U0001FAFF"
    "\U00002600-\U000027BF"
    "\U0001F1E6-\U0001F1FF"
    "\U00002190-\U000021FF"
    "\U00002B00-\U00002BFF"
    "\U0000FE00-\U0000FE0F"
    "\U0001F000-\U0001F0FF"
    "\U00002000-\U0000206F"  # علامات ترقيم عامة / مسافات خاصة
    "\U0000200B-\U0000200F"
    "⁦-⁩"          # محارف التوجيه ثنائي الاتجاه
    "]+",
    flags=re.UNICODE,
)

_URL = re.compile(r"https?://\S+|t\.me/\S+|www\.\S+")
_TASHKEEL = re.compile(r"[ؐ-ًؚ-ٰٟۖ-ۭـ]")  # تشكيل + تطويل
_NON_AR = re.compile(r"[^ء-ي\s]")  # أبقِ الحروف العربية والمسافات فقط

# البادئات المتكرّرة التي تُحذف من بداية المنشور (قد تتكرّر متتالية)
_PREFIXES = [
    "عاجل", "عاجل جدا", "متابعة", "تحديث", "شاهد", "ترجمة قدس", "ترجمة",
    "فيديو", "صورة", "صور", "بالفيديو", "بالصور", "بالصورة", "خاص",
    "مباشر", "بث مباشر", "حصري", "هام", "للنشر", "تنويه", "إعلان",
    "مانشيت", "تقرير", "موجز", "خبر", "بيان",
]
# نبني نمط بادئة يلتقط الفواصل الشائعة (| : - ـ # . ، …) بعد كلمة البادئة
_PREFIX_RE = re.compile(
    r"^(?:\s*(?:%s)\s*[\|\:\-ـ\#\.\،,…\s]*)+" % "|".join(map(re.escape, _PREFIXES))
)


def _strip_prefixes(t: str) -> str:
    """يحذف البادئات المتكرّرة من بداية النص حتى تستقر."""
    prev = None
    while prev != t:
        prev = t
        t = _PREFIX_RE.sub("", t, count=1).strip()
    return t


def norm(text) -> str:
    """تطبيع عربي كامل للنص لأغراض المقارنة وإزالة التكرار."""
    if text is None or (isinstance(text, float) and pd.isna(text)):
        return ""
    t = str(text)
    t = _URL.sub(" ", t)                 # احذف الروابط
    t = _EMOJI.sub(" ", t)               # احذف الإيموجي والرموز
    t = t.replace("*", " ").replace('"', " ").replace("”", " ").replace("“", " ")
    t = t.replace("«", " ").replace("»", " ").replace("'", " ")
    t = _TASHKEEL.sub("", t)             # احذف التشكيل والتطويل
    # توحيد الألف والياء والتاء المربوطة والهمزات
    t = re.sub(r"[إأآاٱ]", "ا", t)
    t = t.replace("ى", "ي").replace("ئ", "ي").replace("ؤ", "و")
    t = t.replace("ة", "ه")
    t = _strip_prefixes(t)               # احذف البادئات بعد التوحيد جزئياً
    t = _NON_AR.sub(" ", t)              # أبقِ العربية فقط
    t = re.sub(r"\s+", " ", t).strip()
    # إعادة محاولة حذف البادئات بعد التنظيف الكامل
    t = _strip_prefixes(t)
    return t


# ───────────────────────── الفلتر الجغرافي (غزة) ─────────────────────────

GAZA_TERMS = [
    "غزة", "القطاع", "خان يونس", "خانيونس", "رفح", "جباليا", "النصيرات",
    "دير البلح", "بيت حانون", "الشجاعية", "الزيتون", "المغازي", "البريج",
    "المعمداني", "الشفاء", "بيت لاهيا", "المواصي", "تل الهوا", "الصبرة",
    "الشيخ رضوان", "نتساريم", "الخط الأصفر",
]
# نطبّع مصطلحات غزة بنفس دالة التطبيع لنطابقها على النص المطبّع
_GAZA_NORM = sorted({norm(x) for x in GAZA_TERMS if norm(x)}, key=len, reverse=True)
_GAZA_RE = re.compile("|".join(re.escape(x) for x in _GAZA_NORM))


def is_gaza(ntext: str) -> bool:
    return bool(_GAZA_RE.search(ntext))


# ───────────────────────── التصنيف ─────────────────────────

EVENT_TERMS = [
    "قصف", "غارة", "استهداف", "اقتحام", "اجتياح", "توغل", "نسف", "هدم",
    "تفجير", "اطلاق نار", "اشتباك", "استشهاد", "شهيد", "شهداء", "اصابة",
    "جرحى", "مجزرة", "انفجار", "حصار", "نزوح", "تهجير", "اعتقال", "عملية",
    "قنص", "مسيره", "مدفعي", "صاروخ", "اغتيال", "قتل", "اسر", "انتشال",
    "دمر", "احرق", "طعن", "دهس", "كمين", "اعدام", "مقتل",
]
POLITICAL_TERMS = [
    "صرح", "قال", "اكد", "طالب", "دعا", "ناشد", "استنكر", "ادان", "ندد",
    "رحب", "حذر", "اعتبر", "راى", "شدد", "علق", "رد", "نفي", "اتهم",
    "هدد", "بيان", "تصريح", "موقف", "مؤتمر صحفي", "خطاب", "نعتبر",
    "ندعو", "نطالب",
]
_EVENT_NORM = sorted({norm(x) for x in EVENT_TERMS if norm(x)}, key=len, reverse=True)
_POL_NORM = sorted({norm(x) for x in POLITICAL_TERMS if norm(x)}, key=len, reverse=True)
_EVENT_RE = re.compile("|".join(re.escape(x) for x in _EVENT_NORM))
_POL_RE = re.compile("|".join(re.escape(x) for x in _POL_NORM))


def classify(ntext: str) -> str:
    """event إن احتوى مصطلحات ميدانية (الأولوية)، political إن احتوى قول/موقف فقط، وإلا other."""
    has_event = bool(_EVENT_RE.search(ntext))
    if has_event:
        return "event"
    if _POL_RE.search(ntext):
        return "political"
    return "other"


# ───────────────────────── التشغيل ─────────────────────────

def main():
    if not os.path.exists(XLSX):
        sys.exit("✗ لم يُعثر على ملف الإدخال: %s" % XLSX)

    print("• قراءة الإكسل (قد يستغرق دقيقة)…", flush=True)
    df = pd.read_excel(XLSX, sheet_name=SHEET, engine="openpyxl")
    print("  صفوف خام:", len(df), "| أعمدة:", list(df.columns))

    # توحيد أسماء الأعمدة (إزالة المسافات الزائدة)
    df.columns = [str(c).strip() for c in df.columns]

    # التاريخ واليوم
    df["date_utc"] = pd.to_datetime(df["date_utc"], errors="coerce")
    df = df.dropna(subset=["date_utc"]).copy()
    df["day"] = df["date_utc"].dt.strftime("%Y-%m-%d")

    # النص المطبّع
    print("• التطبيع العربي…", flush=True)
    df["ntext"] = df["text"].map(norm)
    df = df[df["ntext"].str.len() > 0].copy()

    # الفلتر الجغرافي
    print("• الفلتر الجغرافي (غزة)…", flush=True)
    df["is_gaza"] = df["ntext"].map(is_gaza)
    g = df[df["is_gaza"]].copy()
    print("  بعد فلتر غزة:", len(g), "من", len(df))

    # التصنيف
    print("• التصنيف…", flush=True)
    g["cat"] = g["ntext"].map(classify)
    print("  توزيع الفئات:")
    print(g["cat"].value_counts().to_string())

    # أعمدة رقمية آمنة
    for col in ["views", "forwards", "replies_count", "reactions_sum", "url_count", "msg_id"]:
        if col in g.columns:
            g[col] = pd.to_numeric(g[col], errors="coerce").fillna(0)

    g.to_pickle(OUT)
    print("✓ حُفظ:", OUT, "|", len(g), "صفاً |", g["day"].nunique(), "يوماً")


if __name__ == "__main__":
    main()
