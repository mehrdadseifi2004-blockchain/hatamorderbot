// Hatam order — Cloudflare Worker backend (serverless).
// Frontend: Cloudflare Pages. DB: D1 (binding DB). Files: forwarded to
// admins via Bot API sendDocument, telegram file_id stored in D1
// (R2 not enabled on the account; /api/files/:id proxies getFile download).
// Secrets (set in Cloudflare dashboard, never in code):
//   BOT_TOKEN  — from @BotFather
//   ADMIN_IDS  — comma-separated numeric Telegram IDs, e.g. "123,456"
// Vars: CHANNEL_USERNAME, FRONTEND_URL (wrangler.toml).

const BUDGET_OPTIONS = [
  "۸ تا ۲۰ میلیون تومان",
  "۲۰ تا ۴۰ میلیون تومان",
  "۴۰ تا ۱۰۰ میلیون تومان",
  "۱۰۰ تا ۲۰۰ میلیون تومان",
];
const MUSIC_STYLES = ["پاپ", "رپ / هیپ‌هاپ", "راک", "سنتی", "الکترونیک"];
const STATUSES = ["در حال بررسی", "تأییدشده", "در حال انجام", "تحویل‌شده"];
const SERVICES = [
  { id: "recording", title: "ضبط", icon: "🎙️", price_from: "— (قابل ویرایش)", delivery: "۱ تا ۳ روز کاری",
    includes: ["ضبط وکال و ساز با تجهیزات استودیویی", "راهنمایی اجرای بهترین ضبط", "تحویل فایل‌های خام و تمیز"] },
  { id: "mix-master", title: "میکس و مسترینگ", icon: "🎚️", price_from: "— (قابل ویرایش)", delivery: "۳ تا ۷ روز کاری",
    includes: ["میکس کامل ترک‌ها", "مسترینگ استاندارد پخش (استریمینگ)", "۲ مرحله اصلاح رایگان"] },
  { id: "composition", title: "آهنگسازی", icon: "🎼", price_from: "— (قابل ویرایش)", delivery: "۷ تا ۱۴ روز کاری",
    includes: ["ساخت ملودی و تنظیم اختصاصی بر اساس سبک و حس‌وحال پروژه", "انتخاب سازبندی و صداهای حرفه‌ای استودیویی", "ارائه دمو برای تأیید قبل از اجرای نهایی", "۲ مرحله اصلاح رایگان"] },
  { id: "full-package", title: "پکیج کامل", icon: "📦", price_from: "— (قابل ویرایش)", delivery: "۱۴ تا ۳۰ روز کاری",
    includes: ["آهنگسازی و تنظیم کامل از ایده تا اجرا", "ضبط وکال و ساز با تجهیزات استودیویی", "میکس و مسترینگ استاندارد پخش (استریمینگ)", "همراهی قدم‌به‌قدم تا تحویل فایل نهایی"] },
];
const HERO = {
  badge: "استودیو حاتم 🎧",
  title: "آهنگت رو حرفه‌ای بساز",
  subtitle: "ضبط، میکس و مسترینگ و آهنگسازی با کیفیت استودیویی — سفارش رو همین‌جا ثبت کن و قدم‌به‌قدم پیگیریش کن. (متن معرفی — قابل ویرایش)",
};
const HOW_IT_WORKS = [
  ["۱. سفارش رو ثبت کن", "خدمت + توضیح + فایل نمونه"],
  ["۲. هزینه اعلام می‌شه", "بعد از بررسی پروژه"],
  ["۳. شروع کار", "هماهنگی پرداخت با حاتم"],
  ["۴. تحویل", "فایل نهایی از طریق ربات"],
];
const MAX_FILE = 50 * 1024 * 1024;

const cors = (env) => ({
  "Access-Control-Allow-Origin": env.FRONTEND_URL || "https://hatamorderbot-preview.pages.dev",
  "Access-Control-Allow-Methods": "GET,POST,PATCH,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,X-Telegram-Init-Data",
});
const json = (env, data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...cors(env) } });
const err = (env, status, detail) => json(env, { detail }, status);

const adminIds = (env) => new Set(String(env.ADMIN_IDS || "").split(",").map((s) => s.trim()).filter(Boolean));
const isAdminEnv = (env, user) => !!user && adminIds(env).has(String(user.id));
async function isAdmin(env, user) {
  if (!user) return false;
  if (isAdminEnv(env, user)) return true;
  try {
    const row = await env.DB.prepare("SELECT telegram_id FROM admins WHERE telegram_id=?").bind(user.id).first();
    return !!row;
  } catch { return false; }
}
async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
// One-time admin claim codes: only SHA-256 hashes live in wrangler vars
// (CLAIM_CODE_OWNER_HASH / CLAIM_CODE_HATAM_HASH). Each role claimable once.
async function claimAdmin(env, user, codeText) {
  if (!user || !codeText) return { ok: false, reason: "invalid" };
  const hash = await sha256Hex(String(codeText).trim());
  let role = null;
  if (env.CLAIM_CODE_OWNER_HASH && hash === env.CLAIM_CODE_OWNER_HASH) role = "owner";
  else if (env.CLAIM_CODE_HATAM_HASH && hash === env.CLAIM_CODE_HATAM_HASH) role = "hatam";
  if (!role) return { ok: false, reason: "invalid" };
  const existing = await env.DB.prepare("SELECT telegram_id FROM admins WHERE role=?").bind(role).first();
  if (existing) return { ok: false, reason: "already_claimed", role };
  await env.DB.prepare("INSERT OR IGNORE INTO admins(telegram_id, role) VALUES (?,?)").bind(user.id, role).run();
  return { ok: true, role };
}

async function hmacHex(keyBytes, msg) {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
// Validate Telegram WebApp initData. Returns user object or null.
async function validateInitData(env, initData) {
  if (!env.BOT_TOKEN || !initData) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash");
  const check = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join("\n");
  const secretHex = await hmacHex(new TextEncoder().encode("WebAppData"), env.BOT_TOKEN);
  const secret = Uint8Array.from(secretHex.match(/../g).map((h) => parseInt(h, 16)));
  const expected = await hmacHex(secret, check);
  if (expected !== hash) return null;
  try { return JSON.parse(params.get("user") || "null"); } catch { return null; }
}

async function botApi(env, method, payload, isForm = false) {
  if (!env.BOT_TOKEN) return null;
  const res = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: isForm ? undefined : { "Content-Type": "application/json" },
    body: isForm ? payload : JSON.stringify(payload),
  });
  return res.json().catch(() => null);
}
async function isChannelMember(env, userId) {
  const r = await botApi(env, "getChatMember", { chat_id: env.CHANNEL_USERNAME || "@hatammusic", user_id: userId });
  const st = r?.result?.status;
  return ["creator", "administrator", "member"].includes(st);
}

async function initDb(env) {
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL,
      telegram_id INTEGER NOT NULL, username TEXT DEFAULT '', service_id TEXT NOT NULL,
      service_title TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL,
      style TEXT DEFAULT '', description TEXT NOT NULL, urgency TEXT DEFAULT 'عادی',
      budget TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'در حال بررسی',
      created_at TEXT NOT NULL DEFAULT (datetime('now')))`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS order_files (
      id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL,
      filename TEXT NOT NULL, telegram_file_id TEXT DEFAULT '', size INTEGER DEFAULT 0)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS admins (
      telegram_id INTEGER PRIMARY KEY, role TEXT UNIQUE NOT NULL,
      claimed_at TEXT NOT NULL DEFAULT (datetime('now')))`),
  ]);
}
async function getSetting(env, key, dflt) {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key=?").bind(key).first();
  return row ? row.value : dflt;
}
async function ordersWithFiles(env, rows) {
  const out = [];
  for (const o of rows) {
    const { results } = await env.DB.prepare("SELECT id,filename,size FROM order_files WHERE order_id=?").bind(o.id).all();
    out.push({ ...o, status_index: Math.max(0, STATUSES.indexOf(o.status)), files: results });
  }
  return out;
}
const code = () => "HT-" + [...crypto.getRandomValues(new Uint8Array(6))]
  .map((b) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"[b % 36]).join("");

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(env) });
    try {
      if (path === "/health") {
        const missing = [];
        if (!env.BOT_TOKEN) missing.push("BOT_TOKEN secret");
        if (!env.ADMIN_IDS) missing.push("ADMIN_IDS secret");
        if (!env.DB) missing.push("D1 binding DB");
        return json(env, { ok: missing.length === 0, missing,
          hint: missing.length ? "Set secrets: Cloudflare dashboard → Workers & Pages → hatamorderbot-api → Settings → Variables and Secrets" : "ready" });
      }
      // Protected one-shot Telegram setup: owner claim code (hash in vars)
      // authorizes using env.BOT_TOKEN server-side to verify the bot and
      // point webhook + menu button at this Worker / the Pages frontend.
      if (path === "/api/setup/telegram" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const hash = body.code ? await sha256Hex(String(body.code).trim()) : "";
        if (!env.CLAIM_CODE_OWNER_HASH || hash !== env.CLAIM_CODE_OWNER_HASH)
          return err(env, 403, "کد نامعتبره");
        if (!env.BOT_TOKEN)
          return err(env, 503, "BOT_TOKEN secret not set yet — Cloudflare dashboard → Workers & Pages → hatamorderbot-api → Settings → Variables and Secrets → Add Secret BOT_TOKEN");
        const me = await botApi(env, "getMe", {});
        if (!me?.ok) return json(env, { ok: false, step: "getMe", telegram: me }, 502);
        if ((me.result?.username || "").toLowerCase() !== "hatamorderbot")
          return json(env, { ok: false, step: "getMe", detail: `token belongs to @${me.result?.username}, not @hatamorderbot` }, 502);
        const webhook = await botApi(env, "setWebhook", {
          url: "https://hatamorderbot-api.raja-assistant-api.workers.dev/telegram/webhook" });
        const menuButton = await botApi(env, "setChatMenuButton", {
          menu_button: { type: "web_app", text: "ثبت سفارش",
            web_app: { url: "https://hatamorderbot-preview.pages.dev/" } } });
        return json(env, { ok: !!(webhook?.ok && menuButton?.ok),
          bot: { id: me.result.id, username: me.result.username },
          webhook, menu_button: menuButton });
      }
      if (!env.DB) return err(env, 503, "D1 binding DB missing");
      await initDb(env);
      const channel = env.CHANNEL_USERNAME || "@hatammusic";
      const user = await validateInitData(env, request.headers.get("X-Telegram-Init-Data") || "");
      const membershipRequired = (await getSetting(env, "channel_membership_required", "1")) === "1";

      if (path === "/api/config" && request.method === "GET") {
        return json(env, { hero: HERO, services: SERVICES, how_it_works: HOW_IT_WORKS,
          budget_options: BUDGET_OPTIONS, music_styles: MUSIC_STYLES, statuses: STATUSES,
          channel, demo: false, is_admin: await isAdmin(env, user),
          user: user ? { id: user.id, first_name: user.first_name || "" } : null });
      }
      if (path === "/api/me" && request.method === "GET") {
        if (!user) return err(env, 401, "open inside Telegram");
        const member = (await isAdmin(env, user)) || !membershipRequired ? true : await isChannelMember(env, user.id);
        return json(env, { user, is_admin: await isAdmin(env, user), channel_member: member, channel, membership_required: membershipRequired });
      }
      if (path === "/api/orders" && request.method === "POST") {
        if (!env.BOT_TOKEN) return err(env, 503, "BOT_TOKEN secret not set yet");
        if (!user) return err(env, 401, "open inside Telegram");
        if (membershipRequired && !(await isAdmin(env, user)) && !(await isChannelMember(env, user.id)))
          return err(env, 403, `channel_membership_required:${channel}`);
        const fd = await request.formData();
        const service = SERVICES.find((s) => s.id === fd.get("service_id"));
        if (!service) return err(env, 400, "unknown service");
        const name = String(fd.get("name") || "").trim();
        const phone = String(fd.get("phone") || "").trim();
        const description = String(fd.get("description") || "").trim();
        const style = String(fd.get("style") || "");
        const urgency = fd.get("urgency") === "فوری" ? "فوری" : "عادی";
        const budget = String(fd.get("budget") || "");
        if (!name || !description) return err(env, 400, "name and description are required");
        if (!/^09\d{9}$/.test(phone)) return err(env, 400, "شماره تماس باید با 09 شروع بشه و ۱۱ رقم باشه");
        if (budget && !BUDGET_OPTIONS.includes(budget)) return err(env, 400, "unknown budget option");
        const file = fd.get("file");
        const hasFile = file && typeof file === "object" && file.size > 0;
        if (hasFile && file.size > MAX_FILE) return err(env, 400, "حداکثر هر فایل ۵۰ مگابایت");
        let orderCode, orderId;
        for (let i = 0; i < 10 && !orderId; i++) {
          orderCode = code();
          try {
            const r = await env.DB.prepare(
              `INSERT INTO orders(code,telegram_id,username,service_id,service_title,name,phone,style,description,urgency,budget)
               VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
              .bind(orderCode, user.id, user.username || "", service.id, service.title, name, phone, style, description, urgency, budget).run();
            orderId = r.meta.last_row_id;
          } catch (e) { if (!String(e).includes("UNIQUE")) throw e; }
        }
        if (!orderId) return err(env, 500, "could not create order");
        // Forward file to first admin via Bot API; store telegram file_id.
        let fileId = "";
        if (hasFile) {
          const firstAdmin = [...adminIds(env)][0];
          if (firstAdmin) {
            const form = new FormData();
            form.append("chat_id", firstAdmin);
            form.append("document", file, file.name || "sample");
            form.append("caption", `📎 فایل نمونه سفارش ${orderCode} — ${service.title} — ${name}`);
            const sent = await botApi(env, "sendDocument", form, true);
            fileId = sent?.result?.document?.file_id || "";
          }
          await env.DB.prepare("INSERT INTO order_files(order_id,filename,telegram_file_id,size) VALUES (?,?,?,?)")
            .bind(orderId, file.name || "sample", fileId, file.size).run();
        }
        for (const adminId of adminIds(env)) {
          await botApi(env, "sendMessage", { chat_id: adminId,
            text: `🎧 سفارش جدید ${orderCode}\n${service.title} — ${name}\n${phone}\nبودجه: ${budget || "—"} • تحویل: ${urgency}\n${description.slice(0, 300)}` });
        }
        const order = await env.DB.prepare("SELECT * FROM orders WHERE id=?").bind(orderId).first();
        return json(env, { ok: true, code: orderCode, order: (await ordersWithFiles(env, [order]))[0] });
      }
      if (path === "/api/orders/mine" && request.method === "GET") {
        if (!user) return err(env, 401, "open inside Telegram");
        const { results } = await env.DB.prepare("SELECT * FROM orders WHERE telegram_id=? ORDER BY id DESC").bind(user.id).all();
        return json(env, { orders: await ordersWithFiles(env, results) });
      }
      if (path === "/api/admin/claim" && request.method === "POST") {
        if (!user) return err(env, 401, "open inside Telegram");
        const body = await request.json().catch(() => ({}));
        const r = await claimAdmin(env, user, body.code || "");
        if (!r.ok) return err(env, r.reason === "already_claimed" ? 409 : 403,
          r.reason === "already_claimed" ? "این کد قبلاً استفاده شده" : "کد نامعتبره");
        return json(env, { ok: true, role: r.role, is_admin: true });
      }
      if (path === "/api/admin/orders" && request.method === "GET") {
        if (!(await isAdmin(env, user))) return err(env, 403, "admin only");
        const { results } = await env.DB.prepare("SELECT * FROM orders ORDER BY id DESC").all();
        return json(env, { orders: await ordersWithFiles(env, results),
          channel_membership_required: membershipRequired, channel });
      }
      const statusMatch = path.match(/^\/api\/admin\/orders\/(\d+)\/status$/);
      if (statusMatch && (request.method === "PATCH" || request.method === "POST")) {
        if (!(await isAdmin(env, user))) return err(env, 403, "admin only");
        const body = await request.json().catch(() => ({}));
        if (!STATUSES.includes(body.status)) return err(env, 400, "unknown status");
        await env.DB.prepare("UPDATE orders SET status=? WHERE id=?").bind(body.status, Number(statusMatch[1])).run();
        const order = await env.DB.prepare("SELECT * FROM orders WHERE id=?").bind(Number(statusMatch[1])).first();
        if (!order) return err(env, 404, "order not found");
        await botApi(env, "sendMessage", { chat_id: order.telegram_id,
          text: `🎧 وضعیت سفارش ${order.code} (${order.service_title}) شد: ${body.status}` });
        return json(env, { ok: true, order: (await ordersWithFiles(env, [order]))[0] });
      }
      if (path === "/api/admin/settings/channel-membership" && request.method === "POST") {
        if (!(await isAdmin(env, user))) return err(env, 403, "admin only");
        const body = await request.json().catch(() => ({}));
        await env.DB.prepare("INSERT INTO settings(key,value) VALUES('channel_membership_required',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
          .bind(body.enabled ? "1" : "0").run();
        return json(env, { ok: true, channel_membership_required: !!body.enabled });
      }
      const fileMatch = path.match(/^\/api\/files\/(\d+)$/);
      if (fileMatch && request.method === "GET") {
        if (!user) return err(env, 401, "open inside Telegram");
        const f = await env.DB.prepare(
          `SELECT order_files.*, orders.telegram_id FROM order_files JOIN orders ON orders.id=order_files.order_id WHERE order_files.id=?`)
          .bind(Number(fileMatch[1])).first();
        if (!f) return err(env, 404, "file not found");
        if (!(await isAdmin(env, user)) && f.telegram_id !== user.id) return err(env, 403, "admin only");
        if (!f.telegram_file_id) return err(env, 404, "file was forwarded to admins on Telegram; no stored copy");
        const gf = await botApi(env, "getFile", { file_id: f.telegram_file_id });
        const filePath = gf?.result?.file_path;
        if (!filePath) return err(env, 502, "telegram getFile failed");
        const dl = await fetch(`https://api.telegram.org/file/bot${env.BOT_TOKEN}/${filePath}`);
        return new Response(dl.body, { status: dl.status, headers: {
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.filename)}`, ...cors(env) } });
      }
      if (path === "/telegram/webhook" && request.method === "POST") {
        const update = await request.json().catch(() => ({}));
        const msg = update.message;
        const text = (msg?.text || "").trim();
        const chatId = msg?.chat?.id;
        if (chatId && text.startsWith("/claim")) {
          const r = await claimAdmin(env, msg.from, text.slice(6).trim());
          await botApi(env, "sendMessage", { chat_id: chatId,
            text: r.ok ? "✅ دسترسی مدیریت فعال شد. مینی‌اپ رو باز کن، تب «مدیریت» رو می‌بینی."
              : r.reason === "already_claimed" ? "این کد قبلاً استفاده شده و دیگه معتبر نیست."
              : "کد نامعتبره. دقیقاً همون کدی که گرفتی رو بعد از /claim بفرست." });
        } else if (chatId && text.startsWith("/whoami")) {
          await botApi(env, "sendMessage", { chat_id: chatId,
            text: `آیدی عددی تلگرام تو: ${msg.from.id}\nاین رو به مدیر بده تا توی ADMIN_IDS بذاره.` });
        } else if (chatId && text.startsWith("/start")) {
          await botApi(env, "sendMessage", { chat_id: chatId,
            text: "سلام! 🎧 به استودیو حاتم خوش اومدی.\nبرای ثبت سفارش ضبط، میکس و مسترینگ یا آهنگسازی، مینی‌اپ رو باز کن:",
            reply_markup: { inline_keyboard: [[{ text: "ثبت سفارش 🎧", web_app: { url: env.FRONTEND_URL || "https://hatamorderbot-preview.pages.dev/" } }]] } });
        }
        return json(env, { ok: true });
      }
      return err(env, 404, "not found");
    } catch (e) {
      return err(env, 500, String(e).slice(0, 300));
    }
  },
};
