#!/usr/bin/env python3
"""Hatam order bot — plain Bot API long polling, no extra dependencies.

/start  -> welcome message with a WebApp button opening the mini app.
Run:    python3 bot.py        (reads BOT_TOKEN / WEBAPP_URL from .env)
"""
import json
import os
import time
import urllib.request
from pathlib import Path


def load_env():
    env_file = Path(__file__).parent / ".env"
    if env_file.exists():
        for line in env_file.read_text().splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                os.environ.setdefault(key.strip(), value.strip())


load_env()
TOKEN = os.getenv("BOT_TOKEN", "").strip()
WEBAPP_URL = os.getenv("WEBAPP_URL", "http://localhost:8000")


def api(method, **params):
    req = urllib.request.Request(
        f"https://api.telegram.org/bot{TOKEN}/{method}",
        data=json.dumps(params).encode(),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=35) as resp:
        return json.load(resp)


def handle(message):
    chat_id = message["chat"]["id"]
    text = (message.get("text") or "").strip()
    if text.startswith("/start") or text.startswith("/order"):
        api("sendMessage", chat_id=chat_id,
            text="سلام! 🎧 به استودیو حاتم خوش اومدی.\n"
                 "برای ثبت سفارش ضبط، میکس و مسترینگ یا آهنگسازی، مینی‌اپ رو باز کن:",
            reply_markup={"inline_keyboard": [[
                {"text": "🎵 ثبت سفارش", "web_app": {"url": WEBAPP_URL}}
            ]]})
    else:
        api("sendMessage", chat_id=chat_id,
            text="برای ثبت سفارش /start رو بزن 🎧")


def main():
    if not TOKEN:
        raise SystemExit("BOT_TOKEN is empty — copy .env.example to .env and fill it in.")
    me = api("getMe")["result"]
    print(f"@{me['username']} is polling… mini app: {WEBAPP_URL}")
    offset = 0
    while True:
        try:
            updates = api("getUpdates", offset=offset, timeout=30)["result"]
            for update in updates:
                offset = update["update_id"] + 1
                if "message" in update:
                    handle(update["message"])
        except Exception as exc:  # keep polling through network hiccups
            print("poll error:", exc)
            time.sleep(3)


if __name__ == "__main__":
    main()
