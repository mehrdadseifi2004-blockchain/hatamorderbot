/* Hatam order mini app — vanilla JS, RTL Persian */
const tg = window.Telegram?.WebApp;
if (tg) { tg.ready(); tg.expand(); }

const API_BASE = "https://hatamorderbot-api.raja-assistant-api.workers.dev";
const state = { config: null, tab: "home", service: null };
const $app = document.getElementById("app");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function headers() {
  return tg?.initData ? { "X-Telegram-Init-Data": tg.initData } : {};
}
async function api(path, opts = {}) {
  const res = await fetch(API_BASE + path, { ...opts, headers: { ...headers(), ...(opts.headers || {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || res.statusText);
  return data;
}
function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg; t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 3200);
}
const faDate = (iso) => (iso || "").slice(0, 10).replaceAll("-", "/");

/* ---------- shared bits ---------- */
function progressHtml(order) {
  const statuses = state.config.statuses;
  const idx = order.status_index;
  const pct = statuses.length > 1 ? (idx / (statuses.length - 1)) * 100 : 0;
  // RTL: progress fills from the right
  return `<div class="progress">
    <div class="track"></div>
    <div class="fill" style="width:${pct}%;margin-right:0"></div>
    <div class="dots">${statuses.map((_, i) =>
      `<span class="dot ${i <= idx ? "done" : ""}"></span>`).join("")}</div>
    <div class="labels">${statuses.map((s) => `<span>${esc(s)}</span>`).join("")}</div>
  </div>`;
}
function orderCard(order, admin = false) {
  const urgent = order.urgency === "فوری" ? " • فوری ⚡" : "";
  const who = admin ? ` • ${esc(order.name)}` : "";
  const files = order.files || [];
  const fileLinks = files.map((f) =>
    f.size > 0
      ? `<a href="${API_BASE}/api/files/${f.id}" target="_blank">${esc(f.filename)}</a>`
      : `<span>${esc(f.filename)}</span>`).join("، ");
  let actions = "";
  if (admin) {
    const idx = order.status_index, last = state.config.statuses.length - 1;
    actions = `<div class="admin-actions">
      <button data-act="prev" data-id="${order.id}" ${idx === 0 ? "disabled" : ""}>مرحله قبل</button>
      <button class="primary" data-act="next" data-id="${order.id}" ${idx === last ? "disabled" : ""}>
        ${idx === last ? "تحویل‌شده ✅" : "مرحله بعد ←"}</button>
    </div>`;
  }
  return `<div class="card order-card">
    <div class="order-head"><h3>${esc(order.service_title)}</h3>
      <span class="status-pill">${esc(order.status)}</span></div>
    <div class="order-meta">کد: ${esc(order.code)} • ${faDate(order.created_at)}${who}${urgent}</div>
    ${progressHtml(order)}
    <div class="files-row"><span>فایل‌ها 📎</span><span>${files.length} فایل</span></div>
    ${admin && fileLinks ? `<div class="files-row"><span class="muted">دانلود:</span><span>${fileLinks}</span></div>` : ""}
    ${actions}
  </div>`;
}

/* ---------- home ---------- */
function viewHome() {
  const c = state.config;
  $app.innerHTML = `
    <section class="card hero">
      <span class="badge">${esc(c.hero.badge)}</span>
      <h1>${esc(c.hero.title)}</h1>
      <p>${esc(c.hero.subtitle)}</p>
      <svg class="wave" viewBox="0 0 400 34" preserveAspectRatio="none">
        <path d="M0,20 Q50,4 100,18 T200,18 T300,14 T400,20" fill="none"
              stroke="rgba(245,197,96,.75)" stroke-width="2.5"/>
      </svg>
    </section>
    <h2 class="section-title">خدمات</h2>
    <div class="services">
      ${c.services.map((s) => `
        <button class="service-card" data-service="${s.id}">
          <div class="service-icon">${s.icon}</div>
          <h3>${esc(s.title)}</h3>
          <div class="price">شروع از ${esc(s.price_from)}</div>
          <div class="delivery">⏱️ تحویل: ${esc(s.delivery)}</div>
        </button>`).join("")}
    </div>
    <h2 class="section-title">چطور کار می‌کنه؟</h2>
    <section class="card steps">
      ${c.how_it_works.map(([t, d]) =>
        `<div class="step-row"><b>${esc(t)}</b><span>${esc(d)}</span></div>`).join("")}
    </section>`;
  $app.querySelectorAll("[data-service]").forEach((el) =>
    el.addEventListener("click", () => viewService(el.dataset.service)));
}

/* ---------- service + order form ---------- */
function viewService(serviceId) {
  const c = state.config;
  const s = c.services.find((x) => x.id === serviceId);
  state.service = s;
  const form = { style: "", urgency: "عادی", budget: "", file: null };
  $app.innerHTML = `
    <div class="back-row">
      <button class="back-btn" id="back" aria-label="بازگشت">→</button>
      <h2>${esc(s.title)} ${s.icon}</h2>
    </div>
    <section class="card">
      <h3 style="margin-bottom:8px">شامل:</h3>
      <ul class="includes">${s.includes.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>
      <div class="meta-row"><span class="k">هزینه</span><span class="v">شروع از ${esc(s.price_from)}</span></div>
      <div class="meta-row"><span class="k">زمان تحویل</span><span class="v">${esc(s.delivery)}</span></div>
    </section>

    <h2 class="section-title">ثبت سفارش</h2>
    <section class="card">
      <label class="field-label" style="margin-top:0">نام و نام خانوادگی <span class="req">*</span></label>
      <input type="text" id="f-name" placeholder="مثلاً علی رضایی">
      <label class="field-label">شماره تماس <span class="req">*</span></label>
      <input type="tel" id="f-phone" placeholder="09xxxxxxxxx" dir="ltr" style="text-align:right">
      <label class="field-label">سبک موسیقی</label>
      <div class="chips" id="f-styles">
        ${c.music_styles.map((m) => `<button class="chip" data-v="${esc(m)}">${esc(m)}</button>`).join("")}
      </div>
      <label class="field-label">توضیح پروژه <span class="req">*</span></label>
      <textarea id="f-desc" placeholder="درباره پروژه‌ت بنویس: چی می‌خوای، حس‌وحالش چیه، نمونه مشابهی داری؟"></textarea>
      <label class="field-label">فایل نمونه یا مرجع (اختیاری)</label>
      <div class="upload-box" id="f-upload">
        <div class="big">🎵</div>
        <p id="f-upload-text">برای انتخاب فایل صوتی یا سند بزن</p>
        <small>حداکثر هر فایل ۵۰ مگابایت</small>
      </div>
      <input type="file" id="f-file" hidden accept="audio/*,.pdf,.doc,.docx,.zip,.txt">
      <label class="field-label">مهلت تحویل</label>
      <div class="toggle" id="f-urgency">
        <button data-v="عادی" class="selected">عادی</button>
        <button data-v="فوری">فوری ⚡</button>
      </div>
      <label class="field-label">بودجه تقریبی</label>
      <div class="chips" id="f-budgets">
        ${c.budget_options.map((b) => `<button class="chip" data-v="${esc(b)}">${esc(b)}</button>`).join("")}
      </div>
    </section>

    <section class="card summary" id="f-summary"></section>
    <button class="gold-btn" id="f-submit">ثبت سفارش ✅</button>`;

  const summary = () => {
    document.getElementById("f-summary").innerHTML =
      `خلاصه سفارش: ${esc(s.title)} • تحویل ${esc(form.urgency)}${form.budget ? " • " + esc(form.budget) : ""}<br>
       <small>هزینه نهایی بعد از بررسی پروژه اعلام می‌شه.</small>`;
  };
  summary();

  document.getElementById("back").addEventListener("click", () => { hideMainButton(); viewHome(); });
  const chipGroup = (id, key) => {
    document.querySelectorAll(`#${id} .chip`).forEach((el) =>
      el.addEventListener("click", () => {
        const was = el.classList.contains("selected");
        document.querySelectorAll(`#${id} .chip`).forEach((x) => x.classList.remove("selected"));
        if (!was) el.classList.add("selected");
        form[key] = was ? "" : el.dataset.v;
        summary();
      }));
  };
  chipGroup("f-styles", "style");
  chipGroup("f-budgets", "budget");
  document.querySelectorAll("#f-urgency button").forEach((el) =>
    el.addEventListener("click", () => {
      document.querySelectorAll("#f-urgency button").forEach((x) => x.classList.remove("selected"));
      el.classList.add("selected"); form.urgency = el.dataset.v; summary();
    }));
  const fileInput = document.getElementById("f-file");
  document.getElementById("f-upload").addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    form.file = fileInput.files[0] || null;
    document.getElementById("f-upload-text").textContent =
      form.file ? `📎 ${form.file.name}` : "برای انتخاب فایل صوتی یا سند بزن";
  });

  const submit = async () => {
    const name = document.getElementById("f-name").value.trim();
    const phone = document.getElementById("f-phone").value.trim();
    const description = document.getElementById("f-desc").value.trim();
    if (!name || !phone || !description) return toast("نام، شماره تماس و توضیح پروژه لازمه 🙏");
    if (!/^09\d{9}$/.test(phone)) return toast("شماره تماس باید با 09 شروع بشه و ۱۱ رقم باشه");
    const fd = new FormData();
    fd.append("service_id", s.id); fd.append("name", name); fd.append("phone", phone);
    fd.append("style", form.style); fd.append("description", description);
    fd.append("urgency", form.urgency); fd.append("budget", form.budget);
    if (form.file) fd.append("file", form.file);
    const btn = document.getElementById("f-submit");
    btn.disabled = true; btn.textContent = "در حال ثبت…";
    try {
      const r = await api("/api/orders", { method: "POST", body: fd });
      hideMainButton();
      toast(`سفارشت ثبت شد ✅ کد پیگیری: ${r.code}`);
      switchTab("orders");
    } catch (e) {
      if (String(e.message).startsWith("channel_membership_required")) {
        toast(`اول عضو کانال ${state.config.channel} شو، بعد سفارش ثبت کن 📢`);
      } else toast("خطا: " + e.message);
      btn.disabled = false; btn.textContent = "ثبت سفارش ✅";
    }
  };
  document.getElementById("f-submit").addEventListener("click", submit);
  if (tg?.MainButton) {
    tg.MainButton.setText("ثبت سفارش ✅");
    tg.MainButton.show();
    tg.MainButton.onClick(submit);
    state._mainBtnHandler = submit;
  }
  window.scrollTo(0, 0);
}
function hideMainButton() {
  if (tg?.MainButton) {
    if (state._mainBtnHandler) tg.MainButton.offClick(state._mainBtnHandler);
    tg.MainButton.hide();
  }
}

/* ---------- my orders ---------- */
async function viewOrders() {
  hideMainButton();
  $app.innerHTML = `<h2 class="page-title">سفارش‌های من 📦</h2><p class="muted">در حال بارگذاری…</p>`;
  try {
    const { orders } = await api("/api/orders/mine");
    if (!orders.length) {
      $app.innerHTML = `<h2 class="page-title">سفارش‌های من 📦</h2>
        <div class="empty"><div class="note">🎵</div>
        <p>هنوز سفارشی ثبت نکردی.</p>
        <button class="gold-btn" id="first-order">ثبت اولین سفارش</button></div>`;
      document.getElementById("first-order").addEventListener("click", () => switchTab("home"));
      return;
    }
    $app.innerHTML = `<h2 class="page-title">سفارش‌های من 📦</h2>` +
      orders.map((o) => orderCard(o)).join("");
  } catch (e) { $app.innerHTML = `<p>خطا: ${esc(e.message)}</p>`; }
}

/* ---------- admin ---------- */
async function viewAdmin() {
  hideMainButton();
  $app.innerHTML = `<h2 class="page-title">مدیریت سفارش‌ها 🎧</h2><p class="muted">در حال بارگذاری…</p>`;
  try {
    const data = await api("/api/admin/orders");
    const on = data.channel_membership_required;
    $app.innerHTML = `
      <h2 class="page-title">مدیریت سفارش‌ها 🎧</h2>
      <p class="page-sub">سفارش‌ها رو ببین و نمونه‌کار مشتری‌ها رو همین‌جا پخش یا دانلود کن.</p>
      <section class="card" style="margin-bottom:16px">
        <div class="switch-row">
          <div>
            <h3>عضویت اجباری کانال 📢</h3>
            <p class="muted" style="line-height:1.9;margin:8px 0 0">
              کاربرها برای ورود و ثبت سفارش باید عضو کانال
              <span dir="ltr">${esc(data.channel)}</span> باشن.<br>
              <span id="membership-state">${on ? "روشنه — فقط اعضای کانال وارد می‌شن." : "خاموشه — همه می‌تونن سفارش ثبت کنن."}</span>
            </p>
          </div>
          <label class="switch"><input type="checkbox" id="membership-toggle" ${on ? "checked" : ""}>
            <span class="slider"></span></label>
        </div>
      </section>
      ${data.orders.length ? data.orders.map((o) => orderCard(o, true)).join("")
                           : `<p class="muted">هنوز سفارشی ثبت نشده.</p>`}`;

    document.getElementById("membership-toggle").addEventListener("change", async (e) => {
      try {
        await api("/api/admin/settings/channel-membership", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ enabled: e.target.checked }),
        });
        document.getElementById("membership-state").textContent = e.target.checked
          ? "روشنه — فقط اعضای کانال وارد می‌شن." : "خاموشه — همه می‌تونن سفارش ثبت کنن.";
        toast("تنظیمات ذخیره شد ✅");
      } catch (err) { toast("خطا: " + err.message); e.target.checked = !e.target.checked; }
    });

    $app.querySelectorAll("[data-act]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const order = data.orders.find((o) => o.id === Number(btn.dataset.id));
        const next = order.status_index + (btn.dataset.act === "next" ? 1 : -1);
        btn.disabled = true;
        try {
          await api(`/api/admin/orders/${order.id}/status`, {
            method: "PATCH", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: state.config.statuses[next] }),
          });
          toast(`وضعیت ${order.code} شد: ${state.config.statuses[next]}`);
          viewAdmin();
        } catch (err) { toast("خطا: " + err.message); btn.disabled = false; }
      }));
  } catch (e) {
    $app.innerHTML = `<h2 class="page-title">مدیریت سفارش‌ها 🎧</h2>
      <section class="card"><p>این بخش فقط برای مدیره. 🔒</p>
      <p class="muted">آیدی عددی تلگرامت باید توی ADMIN_IDS روی کلادفلر باشه (با /whoami به ربات بگیرش).</p></section>`;
  }
}

/* ---------- nav / boot ---------- */
function switchTab(tab) {
  state.tab = tab;
  document.querySelectorAll("#bottom-nav button").forEach((b) =>
    b.classList.toggle("active", b.dataset.tab === tab));
  if (tab === "home") { hideMainButton(); viewHome(); }
  if (tab === "orders") viewOrders();
  if (tab === "admin") viewAdmin();
  window.scrollTo(0, 0);
}
document.querySelectorAll("#bottom-nav button").forEach((b) =>
  b.addEventListener("click", () => switchTab(b.dataset.tab)));

(async () => {
  try {
    state.config = await api("/api/config");
    document.querySelector('[data-tab="admin"]').style.display =
      state.config.is_admin ? "" : "none";
    viewHome();
  } catch (e) {
    $app.innerHTML = `<section class="card"><p>خطا در بارگذاری: ${esc(e.message)}</p></section>`;
  }
})();
