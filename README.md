# Hatam order 🎧 — مینی‌اپ سفارش استودیو حاتم

## معماری زنده (سرورلس — همه‌چیز روی کلادفلر خودت)

- **فرانت‌اند:** Cloudflare Pages — https://hatamorderbot-preview.pages.dev/
  (فایل‌های `static/` + `index.html` ریشه؛ بدون mock)
- **بک‌اند:** Cloudflare Worker — `worker/src/index.js`
  https://hatamorderbot-api.raja-assistant-api.workers.dev (`/health` برای وضعیت)
- **دیتابیس:** Cloudflare D1 به اسم `hatamorderbot` (سفارش‌ها، فایل‌ها، تنظیمات، مدیرها)
- **فایل نمونه مشتری:** با Bot API برای مدیرها ارسال می‌شه و `file_id` تلگرام
  توی D1 ذخیره می‌شه (R2 روی اکانت فعال نیست)؛ دانلود از `/api/files/:id`.
- **ربات:** webhook روی Worker (`/telegram/webhook`) — `/start` دکمه مینی‌اپ می‌ده،
  `/whoami` آیدی عددی رو می‌گه، `/claim <code>` دسترسی مدیریت رو فعال می‌کنه.
- نسخه FastAPI (`app/`) برای اجرای محلی/اذیت‌کردن روی لپ‌تاپ مونده.

### قدم‌های تو (یک‌بار)

1. **سکرت‌ها:** داشبورد Cloudflare ← Workers & Pages ← `hatamorderbot-api` ←
   Settings ← Variables and Secrets ← Add ← نوع **Secret**:
   - `BOT_TOKEN` — توکن @hatamorderbot از @BotFather
   - `ADMIN_IDS` — آیدی عددی مدیرها با کاما (اختیاری اگه از کد claim استفاده می‌کنی)
2. **کدهای مدیریت (claim):** دو کد یک‌بارمصرف هست (یکی مالک، یکی حاتم) که
   جدا بهت داده شدن و هیچ‌جا کامیت نشدن — فقط هش SHA-256 اون‌ها توی
   `worker/wrangler.toml` هست. هر نفر کدش رو با `/claim <code>` به ربات
   می‌فرسته؛ نقشش توی جدول `admins` دیتابیس D1 ثبت می‌شه و کد دیگه کار نمی‌کنه.
   تب «مدیریت» فقط برای مدیرها دیده می‌شه و API مدیریت هم سمت سرور 403 می‌ده.
3. **دکمه منوی ربات:** توی BotFather: `/mybots` ← ربات ← Bot Settings ←
   Menu Button ← آدرس https://hatamorderbot-preview.pages.dev/
   (اگه دکمه منو/وب‌هوک ست نشده بود، با توکن خودت این دو تا رو بزن:)
   ```bash
   curl "https://api.telegram.org/bot$BOT_TOKEN/setChatMenuButton" -H 'Content-Type: application/json' \
     -d '{"menu_button":{"type":"web_app","text":"ثبت سفارش 🎧","web_app":{"url":"https://hatamorderbot-preview.pages.dev/"}}}'
   curl "https://api.telegram.org/bot$BOT_TOKEN/setWebhook" -H 'Content-Type: application/json' \
     -d '{"url":"https://hatamorderbot-api.raja-assistant-api.workers.dev/telegram/webhook","allowed_updates":["message"]}'
   ```

### دیپلوی دوباره

```bash
cd worker && npx wrangler deploy   # بک‌اند
# فرانت: static/ رو روی پروژه Pages به اسم hatamorderbot-preview آپلود کن
```

---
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
