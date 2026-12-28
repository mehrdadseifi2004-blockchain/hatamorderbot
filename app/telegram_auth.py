"""Telegram Mini App initData validation + Bot API helpers (stdlib)."""
import hashlib
import hmac
import json
import urllib.parse
import urllib.request

from . import config

DEMO_USER = {"id": 1001, "first_name": "کاربر دمو", "username": "demo"}


def validate_init_data(init_data: str):
    """Return the Telegram user dict, or None if the signature is bad.
    Algorithm: https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
    """
    if not init_data or not config.BOT_TOKEN:
        return None
    pairs = dict(urllib.parse.parse_qsl(init_data, keep_blank_values=True))
    received_hash = pairs.pop("hash", "")
    if not received_hash:
        return None
    data_check = "\n".join(f"{k}={pairs[k]}" for k in sorted(pairs))
    secret = hmac.new(b"WebAppData", config.BOT_TOKEN.encode(), hashlib.sha256).digest()
    expected = hmac.new(secret, data_check.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, received_hash):
        return None
    try:
        return json.loads(pairs.get("user", "{}"))
    except json.JSONDecodeError:
        return None


def bot_api(method, **params):
    """Call the Bot API. Returns the `result` field or None on failure."""
    if not config.BOT_TOKEN:
        return None
    req = urllib.request.Request(
        f"https://api.telegram.org/bot{config.BOT_TOKEN}/{method}",
        data=json.dumps(params).encode(),
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            data = json.load(resp)
        return data.get("result") if data.get("ok") else None
    except Exception:
        return None


def is_channel_member(telegram_id: int) -> bool:
    """True if the user is a member of CHANNEL_USERNAME.
    Without a token (demo mode) membership is not enforced."""
    if not config.BOT_TOKEN:
        return True
    member = bot_api("getChatMember", chat_id=config.CHANNEL_USERNAME, user_id=telegram_id)
    if member is None:
        return False
    return member.get("status") in ("creator", "administrator", "member", "restricted")
