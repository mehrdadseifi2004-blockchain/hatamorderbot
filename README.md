# Hatam order 🎧 — مینی‌اپ سفارش استودیو حاتم

Telegram Mini App for ordering music-studio services (ضبط / میکس و مسترینگ /
آهنگسازی / پکیج کامل), rebuilt from scratch. FastAPI + SQLite backend,
vanilla HTML/CSS/JS frontend (RTL Persian, B Yekan primary font with YekanBakh fallback, dark brown + gold).

> Font files (`static/BYekan.ttf`, `static/YekanBakh.ttf`) are binary and are not pushed through the GitHub connector — drop them into `static/` locally if missing.

## اجرا روی سیستم خودت (اوبونتو)

```bash
cd hatamorderbot
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

بعد `http://localhost:8000` رو باز کن. **بدون توکن = حالت دمو:** همه صفحه‌ها
کار می‌کنن، چند سفارش نمونه هست، تب مدیریت هم بازه؛ راحت اذیتش کن 😄

## وصل کردن به ربات واقعی

1. `cp .env.example .env` و پرش کن:
   - `BOT_TOKEN` از [@BotFather](https://t.me/BotFather) (هیچ‌وقت کامیتش نکن!)
   - `ADMIN_IDS` آیدی عددی تلگرام خودت (از @userinfobot)، با کاما جدا کن
   - `CHANNEL_USERNAME=@hatammusic`
   - `WEBAPP_URL` آدرس HTTPS عمومی مینی‌اپ (تلگرام فقط HTTPS قبول می‌کنه)
2. سرور رو با env اجرا کن:
   ```bash
   uvicorn app.main:app --host 0.0.0.0 --port 8000 --env-file .env
   ```
3. ربات رو اجرا کن (پاسخ /start با دکمه مینی‌اپ):
   ```bash
   python3 bot.py
   ```
4. توی BotFather دکمه منو رو ست کن: `/mybots` ← رباتت ← Bot Settings ←
   Menu Button ← آدرس `WEBAPP_URL` رو بده.

با توکن واقعی: `initData` تلگرام با HMAC اعتبارسنجی می‌شه، عضویت کانال با
`getChatMember` چک می‌شه (اگه توی مدیریت روشن باشه)، سفارش جدید به ادمین‌ها
پیام می‌ده و تب مدیریت فقط برای `ADMIN_IDS` دیده می‌شه.

## کجا رو دست بزنم؟

| چی | کجا |
|---|---|
| 💰 گزینه‌های بودجه تقریبی | `BUDGET_OPTIONS` در `app/config.py` |
| خدمات، قیمت «شروع از»، زمان تحویل، چک‌لیست «شامل» | `SERVICES` در `app/config.py` |
| متن هیرو و «چطور کار می‌کنه؟» | `HERO` / `HOW_IT_WORKS` در `app/config.py` |
| سبک‌های موسیقی، وضعیت‌های سفارش | `MUSIC_STYLES` / `STATUSES` در `app/config.py` |
| رنگ و ظاهر | `static/style.css` |
| صفحه‌ها و فرم | `static/app.js` |
| API و منطق سرور | `app/main.py` ، دیتابیس `app/db.py` |

⚠️ چک‌لیست «شامل» برای **آهنگسازی** و **پکیج کامل** حدسیه (توی اسکرین‌شات‌ها
نبود) — توی `app/config.py` ویرایشش کن. دکمه‌های مدیریت (مرحله قبل/بعد) هم
طراحی خودمونه.

## Deploy notes

- هر VPS کوچیکی جواب می‌ده: `uvicorn` پشت nginx/Caddy با HTTPS
  (مثلاً Caddy خودش سرتیفیکیت می‌گیره). پورت رو با بقیه پروژه‌ها تداخل نده.
- دیتابیس SQLite (`hatamorder.db`) و فایل‌های آپلودی (`uploads/`) روی دیسکن؛
  ازشون بکاپ بگیر. هر دو توی `.gitignore` هستن.
- برای HTTPS لوکال/تست می‌تونی موقت از تونل استفاده کنی، ولی برای ربات
  واقعی دامنه + HTTPS لازمه.

## API

- `GET /api/config` — خدمات، بودجه‌ها، سبک‌ها
- `POST /api/orders` — ثبت سفارش (multipart، فایل اختیاری تا ۵۰MB)
- `GET /api/orders/mine` — سفارش‌های من
- `GET /api/admin/orders` — همه سفارش‌ها (ادمین)
- `PATCH /api/admin/orders/{id}/status` — تغییر وضعیت (ادمین)
- `POST /api/admin/settings/channel-membership` — عضویت اجباری کانال (ادمین)
- `GET /api/files/{id}` — دانلود فایل سفارش (صاحب سفارش یا ادمین)
