"""Central config — edit me! / کانفیگ مرکزی — همین‌جا ویرایش کن!

Everything the owner is likely to tinker with lives in this file:
services, prices, delivery times, budget options, music styles.
"""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

BOT_TOKEN = os.getenv("BOT_TOKEN", "").strip()
ADMIN_IDS = {int(x) for x in os.getenv("ADMIN_IDS", "").replace(" ", "").split(",") if x.isdigit()}
CHANNEL_USERNAME = os.getenv("CHANNEL_USERNAME", "@hatammusic")
WEBAPP_URL = os.getenv("WEBAPP_URL", "http://localhost:8000")
PORT = int(os.getenv("PORT", "8000"))
# Demo mode: no bot token (or DEMO_MODE=1) -> full UI walkthrough in a
# normal browser, fake user, admin tab unlocked, demo orders seeded.
DEMO_MODE = os.getenv("DEMO_MODE", "").strip() in ("1", "true", "yes") or not BOT_TOKEN

DB_PATH = BASE_DIR / "hatamorder.db"
UPLOAD_DIR = BASE_DIR / "uploads"
MAX_FILE_MB = 50

# ============================================================
# 💰 بودجه تقریبی — BUDGET OPTIONS
# لیست جدید بودجه را فقط همین‌جا عوض کن؛ فرم سفارش خودش آپدیت می‌شه.
# ============================================================
BUDGET_OPTIONS = [
    "۸ تا ۲۰ میلیون تومان",
    "۲۰ تا ۴۰ میلیون تومان",
    "۴۰ تا ۱۰۰ میلیون تومان",
    "۱۰۰ تا ۲۰۰ میلیون تومان",
]

MUSIC_STYLES = ["پاپ", "رپ / هیپ‌هاپ", "راک", "سنتی", "الکترونیک"]

# Order statuses, in progress order. / وضعیت‌های سفارش به ترتیب پیشرفت
STATUSES = ["در حال بررسی", "تأییدشده", "در حال انجام", "تحویل‌شده"]

# Services. price_from is free text shown after «شروع از».
# NOTE: checklists for آهنگسازی and پکیج کامل are GUESSED (not in the
# screenshots) — edit freely. ضبط / میکس و مسترینگ are from screenshots.
SERVICES = [
    {
        "id": "recording",
        "title": "ضبط",
        "icon": "🎙️",
        "price_from": "— (قابل ویرایش)",
        "delivery": "۱ تا ۳ روز کاری",
        "includes": [
            "ضبط وکال و ساز با تجهیزات استودیویی",
            "راهنمایی اجرای بهترین ضبط",
            "تحویل فایل‌های خام و تمیز",
        ],
    },
    {
        "id": "mix-master",
        "title": "میکس و مسترینگ",
        "icon": "🎚️",
        "price_from": "— (قابل ویرایش)",
        "delivery": "۳ تا ۷ روز کاری",
        "includes": [
            "میکس کامل ترک‌ها",
            "مسترینگ استاندارد پخش (استریمینگ)",
            "۲ مرحله اصلاح رایگان",
        ],
    },
    {
        "id": "composition",
        "title": "آهنگسازی",
        "icon": "🎼",
        "price_from": "— (قابل ویرایش)",
        "delivery": "۷ تا ۱۴ روز کاری",
        # ⚠️ GUESSED checklist — not visible in screenshots, please edit.
        "includes": [
            "ساخت ملودی و تنظیم اختصاصی بر اساس سبک و حس‌وحال پروژه",
            "انتخاب سازبندی و صداهای حرفه‌ای استودیویی",
            "ارائه دمو برای تأیید قبل از اجرای نهایی",
            "۲ مرحله اصلاح رایگان",
        ],
    },
    {
        "id": "full-package",
        "title": "پکیج کامل",
        "icon": "📦",
        "price_from": "— (قابل ویرایش)",
        "delivery": "۱۴ تا ۳۰ روز کاری",
        # ⚠️ GUESSED checklist — not visible in screenshots, please edit.
        "includes": [
            "آهنگسازی و تنظیم کامل از ایده تا اجرا",
            "ضبط وکال و ساز با تجهیزات استودیویی",
            "میکس و مسترینگ استاندارد پخش (استریمینگ)",
            "همراهی قدم‌به‌قدم تا تحویل فایل نهایی",
        ],
    },
]

HERO = {
    "badge": "استودیو حاتم 🎧",
    "title": "آهنگت رو حرفه‌ای بساز",
    "subtitle": "ضبط، میکس و مسترینگ و آهنگسازی با کیفیت استودیویی — سفارش رو همین‌جا ثبت کن و قدم‌به‌قدم پیگیریش کن. (متن معرفی — قابل ویرایش)",
}

HOW_IT_WORKS = [
    ("۱. سفارش رو ثبت کن", "خدمت + توضیح + فایل نمونه"),
    ("۲. هزینه اعلام می‌شه", "بعد از بررسی پروژه"),
    ("۳. شروع کار", "هماهنگی پرداخت با حاتم"),
    ("۴. تحویل", "فایل نهایی از طریق ربات"),
]
