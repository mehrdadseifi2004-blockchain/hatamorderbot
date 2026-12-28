"""Hatam order — Telegram Mini App backend (FastAPI + SQLite).

Run:  uvicorn app.main:app --host 0.0.0.0 --port 8000
Without BOT_TOKEN it runs in demo mode (browser walkthrough, seeded orders).
"""
import re
import secrets
from pathlib import Path

from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import config, db
from .telegram_auth import DEMO_USER, is_channel_member, validate_init_data

app = FastAPI(title="Hatam order")
STATIC = config.BASE_DIR / "static"


@app.on_event("startup")
def _startup():
    db.init_db()


# ---------- auth helpers ----------
def current_user(x_telegram_init_data: str = Header(default="")):
    user = validate_init_data(x_telegram_init_data)
    if user and user.get("id"):
        return user
    if config.DEMO_MODE:
        return dict(DEMO_USER)
    raise HTTPException(401, "invalid or missing Telegram initData")


def is_admin(user) -> bool:
    return config.DEMO_MODE or user["id"] in config.ADMIN_IDS


def require_admin(user):
    if not is_admin(user):
        raise HTTPException(403, "admin only")


def membership_required() -> bool:
    return db.get_setting("channel_membership_required", "1") == "1"


# ---------- API ----------
@app.get("/api/config")
def get_config(x_telegram_init_data: str = Header(default="")):
    user = current_user(x_telegram_init_data)
    return {
        "hero": config.HERO,
        "services": config.SERVICES,
        "how_it_works": config.HOW_IT_WORKS,
        "budget_options": config.BUDGET_OPTIONS,
        "music_styles": config.MUSIC_STYLES,
        "statuses": config.STATUSES,
        "channel": config.CHANNEL_USERNAME,
        "demo": config.DEMO_MODE,
        "is_admin": is_admin(user),
        "user": {"id": user["id"], "first_name": user.get("first_name", "")},
    }


@app.get("/api/me")
def me(x_telegram_init_data: str = Header(default="")):
    user = current_user(x_telegram_init_data)
    member = True
    if membership_required() and not is_admin(user):
        member = is_channel_member(user["id"])
    return {"user": user, "is_admin": is_admin(user),
            "channel_member": member, "channel": config.CHANNEL_USERNAME,
            "membership_required": membership_required()}


@app.post("/api/orders")
async def create_order(
    service_id: str = Form(...),
    name: str = Form(...),
    phone: str = Form(...),
    style: str = Form(""),
    description: str = Form(...),
    urgency: str = Form("عادی"),
    budget: str = Form(""),
    file: UploadFile | None = File(None),
    x_telegram_init_data: str = Header(default=""),
):
    user = current_user(x_telegram_init_data)
    if membership_required() and not is_admin(user) and not is_channel_member(user["id"]):
        raise HTTPException(403, f"channel_membership_required:{config.CHANNEL_USERNAME}")
    service = next((s for s in config.SERVICES if s["id"] == service_id), None)
    if not service:
        raise HTTPException(400, "unknown service")
    if not name.strip() or not description.strip():
        raise HTTPException(400, "name and description are required")
    if not re.fullmatch(r"09\d{9}", phone.strip()):
        raise HTTPException(400, "شماره تماس باید با 09 شروع بشه و ۱۱ رقم باشه")
    if urgency not in ("عادی", "فوری"):
        urgency = "عادی"
    if budget and budget not in config.BUDGET_OPTIONS:
        raise HTTPException(400, "unknown budget option")

    order_id, code = db.create_order(user, service, {
        "name": name.strip(), "phone": phone.strip(), "style": style,
        "description": description.strip(), "urgency": urgency, "budget": budget,
    })

    if file is not None and file.filename:
        data = await file.read()
        if len(data) > config.MAX_FILE_MB * 1024 * 1024:
            raise HTTPException(400, f"حداکثر هر فایل {config.MAX_FILE_MB} مگابایت")
        safe = re.sub(r"[^\w.\-]+", "_", Path(file.filename).name) or "file"
        stored = f"{order_id}_{secrets.token_hex(4)}_{safe}"
        (config.UPLOAD_DIR / stored).write_bytes(data)
        db.add_file(order_id, file.filename, stored, len(data))

    # Notify admins on Telegram (best effort, only with a real token).
    from .telegram_auth import bot_api
    for admin_id in config.ADMIN_IDS:
        bot_api("sendMessage", chat_id=admin_id,
                text=f"🎧 سفارش جدید {code}\n{service['title']} — {name.strip()}\n{phone.strip()}\n{description.strip()[:300]}")
    return {"ok": True, "code": code, "order": db.get_order(order_id)}


@app.get("/api/orders/mine")
def my_orders(x_telegram_init_data: str = Header(default="")):
    user = current_user(x_telegram_init_data)
    return {"orders": db.orders_for_user(user["id"])}


@app.get("/api/admin/orders")
def admin_orders(x_telegram_init_data: str = Header(default="")):
    require_admin(current_user(x_telegram_init_data))
    return {"orders": db.all_orders(),
            "channel_membership_required": membership_required(),
            "channel": config.CHANNEL_USERNAME}


class StatusBody(BaseModel):
    status: str


@app.patch("/api/admin/orders/{order_id}/status")
def admin_set_status(order_id: int, body: StatusBody,
                     x_telegram_init_data: str = Header(default="")):
    require_admin(current_user(x_telegram_init_data))
    if body.status not in config.STATUSES:
        raise HTTPException(400, "unknown status")
    if not db.get_order(order_id):
        raise HTTPException(404, "order not found")
    db.set_status(order_id, body.status)
    return {"ok": True, "order": db.get_order(order_id)}


class MembershipBody(BaseModel):
    enabled: bool


@app.post("/api/admin/settings/channel-membership")
def admin_membership(body: MembershipBody,
                     x_telegram_init_data: str = Header(default="")):
    require_admin(current_user(x_telegram_init_data))
    db.set_setting("channel_membership_required", "1" if body.enabled else "0")
    return {"ok": True, "channel_membership_required": body.enabled}


@app.get("/api/files/{file_id}")
def download_file(file_id: int, x_telegram_init_data: str = Header(default="")):
    user = current_user(x_telegram_init_data)
    f = db.get_file(file_id)
    if not f or not f["stored_name"]:
        raise HTTPException(404, "file not found")
    if not is_admin(user) and f["telegram_id"] != user["id"]:
        raise HTTPException(403, "not your file")
    path = config.UPLOAD_DIR / f["stored_name"]
    if not path.exists():
        raise HTTPException(404, "file missing on disk")
    return FileResponse(path, filename=f["filename"])


# ---------- frontend ----------
@app.get("/")
def index():
    return FileResponse(STATIC / "index.html")


app.mount("/static", StaticFiles(directory=STATIC), name="static")


@app.exception_handler(HTTPException)
def http_error(_, exc: HTTPException):
    return JSONResponse({"detail": exc.detail}, status_code=exc.status_code)
