#!/usr/bin/env python3
"""
Support + Trial bot for CFMD panel (Telegram Forum topics).

- Заявка на тест → отдельный топик «Заявки на тест» в форум-группе
- Каждый тикет поддержки → новый топик в той же группе
- Ответы админов в топике уходят юзеру в ЛС

Config: bot_config.py
Run:    python support_bot.py

Бот должен быть админом форум-группы с правом Manage Topics.
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import re
import secrets
import sqlite3
import string
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import aiohttp
import bcrypt
from aiogram import Bot, Dispatcher, F
from aiogram.filters import Command, CommandStart
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.fsm.storage.memory import MemoryStorage
from aiogram.types import (
    CallbackQuery,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    Message,
)

try:
    import bot_config as cfg
except ImportError as e:
    raise SystemExit(
        "Создай bot_config.py из bot_config.example.py и заполни BOT_TOKEN / SUPPORT_GROUP_ID"
    ) from e

BOT_TOKEN = str(getattr(cfg, "BOT_TOKEN", "")).strip()
SUPPORT_ADMIN_IDS = {int(x) for x in getattr(cfg, "SUPPORT_ADMIN_IDS", [])}
SUPPORT_GROUP_ID = int(getattr(cfg, "SUPPORT_GROUP_ID", 0) or 0)
TRIAL_TOPIC_ID_CFG = int(getattr(cfg, "TRIAL_TOPIC_ID", 0) or 0)
DB_PATH = str(getattr(cfg, "DB_PATH", "users_data.db"))
TRIAL_DAYS = int(getattr(cfg, "TRIAL_DAYS", 2))
PANEL_URL = str(getattr(cfg, "PANEL_URL", "")).rstrip("/")
FORUM_PM_TO = str(getattr(cfg, "FORUM_PM_TO", "")).strip() or "поддержке проекта"
TRIAL_TOPIC_NAME = str(getattr(cfg, "TRIAL_TOPIC_NAME", "🧪 Заявки на тест")).strip()
PAYMENTS_TOPIC_ID_CFG = int(getattr(cfg, "PAYMENTS_TOPIC_ID", 0) or 0)
PAYMENTS_TOPIC_NAME = str(getattr(cfg, "PAYMENTS_TOPIC_NAME", "💳 Оплаты")).strip()
HELEKET_MERCHANT = str(getattr(cfg, "HELEKET_MERCHANT", "")).strip()
HELEKET_API_KEY = str(getattr(cfg, "HELEKET_API_KEY", "")).strip()
HELEKET_CALLBACK_URL = str(getattr(cfg, "HELEKET_CALLBACK_URL", "")).strip()

PLANS = {
    "week": {"days": 7, "usd": 300, "label_ru": "1 неделя", "label_en": "1 week"},
    "2weeks": {"days": 14, "usd": 500, "label_ru": "2 недели", "label_en": "2 weeks"},
    "month": {"days": 30, "usd": 800, "label_ru": "1 месяц", "label_en": "1 month"},
}
HELEKET_API = "https://api.heleket.com/v1"

if not BOT_TOKEN or BOT_TOKEN.startswith("PUT_"):
    raise SystemExit("Укажи BOT_TOKEN в bot_config.py")
if len(SUPPORT_ADMIN_IDS) < 1:
    raise SystemExit("Укажи хотя бы один ID в SUPPORT_ADMIN_IDS")

# SUPPORT_GROUP_ID можно = 0 на первом запуске: зайди в группу → /chatid → пропиши id в конфиг
if not SUPPORT_GROUP_ID:
    print("WARN: SUPPORT_GROUP_ID не задан. Запусти бота, напиши /chatid в группе, затем пропиши id в bot_config.py")

URL_RE = re.compile(r"^https?://\S+$", re.I)

# ─── I18N ─────────────────────────────────────────────────────────────────────
T = {
    "ru": {
        "choose_lang": "Выбери язык / Choose language:",
        "lang_saved": "Язык сохранён: Русский",
        "hello": (
            "Привет! Здесь можно:\n"
            "• купить / продлить подписку (через тикет)\n"
            "• подать заявку на тест ({days} дня)\n"
            "• открыть тикет в поддержку\n\n"
            "Выбери действие:"
        ),
        "menu": "Меню:",
        "cancelled": "Отменено.",
        "btn_trial": "🧪 Заявка на тест ({days} дня)",
        "btn_ticket": "💬 Поддержка / тикет",
        "btn_status": "ℹ️ Мой статус",
        "btn_lang": "🌐 Язык",
        "btn_buy": "💳 Купить / продлить",
        "btn_cancel": "« Отмена",
        "btn_close_ticket": "🗑 Закрыть тикет",
        "btn_menu": "« В меню",
        "btn_pay": "Оплатить",
        "choose_plan": "Выбери тариф:",
        "plan_line": "{label} — ${usd}",
        "invoice_wait": "Создаю счёт…",
        "invoice_fail": "Не удалось создать счёт. Попробуй позже или напиши в поддержку.",
        "invoice_text": (
            "<b>{label}</b> — ${usd}\n\n"
            "Оплати по кнопке ниже.\n"
            "Счёт действует около часа — статус проверим автоматически."
        ),
        "invoice_no_heleket": "Оплата временно недоступна (Heleket не настроен).",
        "buy_via_ticket": (
            "💳 <b>Покупка / продление подписки</b>\n\n"
            "Тарифы:\n"
            "• 1 неделя — <b>$300</b>\n"
            "• 2 недели — <b>$500</b>\n"
            "• 1 месяц — <b>$800</b>\n\n"
            "Онлайн-оплата пока не подключена.\n"
            "Для покупки или продления открой тикет в поддержку."
        ),
        "paid_ok": "✅ Оплата получена!\nТариф <b>{label}</b> активен до <b>{exp}</b> UTC",
        "paid_expired": "Счёт истёк. Создай новый.",
        "paid_fail": "Оплата не прошла. Попробуй снова или напиши в поддержку.",
        "sub_until": "✅ Подписка до <b>{exp}</b> UTC",
        "sub_expired": "❌ Подписка истекла (<code>{exp}</code>)",
        "sub_none": "❌ Подписки нет",
        "trial_pending": "⏳ Заявка на тест на рассмотрении",
        "trial_done": "✅ Тест уже выдавался",
        "trial_never": "Тест ещё не брали",
        "ticket_open": "Открытый тикет #{id}",
        "ticket_none": "Открытых тикетов нет",
        "dash_login": "Логин панели: <code>{user}</code>",
        "dash_none": "Аккаунта панели ещё нет",
        "alert_has_sub": "У тебя уже есть активная подписка",
        "alert_trial_pending": "Заявка уже на рассмотрении",
        "alert_trial_used": "Тест уже выдавался ранее",
        "trial_ask": (
            "Заявка на тест ({days} дня).\n\n"
            "⚠️ Перед подачей напиши слово <b>test</b> в личные сообщения форума → <b>{pm}</b>.\n"
            "Без этого заявка не будет одобрена.\n\n"
            "Пришли ссылку на свой профиль форума (http/https):"
        ),
        "trial_bad_url": "Нужна ссылка вида https://forum.example/user/...\nПришли ещё раз:",
        "trial_blocked": "Заявку подать нельзя.",
        "trial_sent": (
            "Заявка #{id} отправлена. Жди решения.\n\n"
            "Напоминание: в ЛС форума ({pm}) должно быть слово <b>test</b>."
        ),
        "trial_group_fail": "Не удалось отправить в группу поддержки: <code>{err}</code>",
        "trial_approved": (
            "✅ Тест одобрен на <b>{days}</b> дн.\n"
            "Подписка до: <b>{exp}</b> UTC"
        ),
        "trial_panel": "Панель: {url}",
        "trial_creds": "Логин: <code>{user}</code>\nПароль: <code>{pass}</code>",
        "trial_old_login": "Логин панели: <code>{user}</code> (пароль прежний)",
        "trial_rejected": "❌ Заявка на тест отклонена.",
        "ticket_opened": "Тикет <b>#{id}</b> открыт.\nНапиши сообщение — оно уйдёт в чат поддержки:",
        "ticket_missing": "Тикет не найден или закрыт.",
        "ticket_need_text": "Пришли текстом.",
        "ticket_topic_err": "Ошибка топика: {err}",
        "ticket_send_err": "Не отправилось в группу: {err}",
        "ticket_sent": "Отправлено в поддержку. Можешь писать ещё сюда же.",
        "ticket_closed": "Тикет #{id} закрыт.",
        "ticket_closed_by_staff": "Тикет #{id} закрыт поддержкой.",
        "ticket_create_fail": "Не удалось создать топик: {err}",
        "support_reply": "💬 Ответ поддержки (тикет #{id}):\n\n{body}",
        "no_access": "Нет доступа",
        "not_found": "Не найден",
        "already_closed": "Уже закрыт",
        "closed": "Закрыт",
    },
    "en": {
        "choose_lang": "Choose language / Выбери язык:",
        "lang_saved": "Language saved: English",
        "hello": (
            "Hi! Here you can:\n"
            "• buy / renew a subscription (via ticket)\n"
            "• apply for a {days}-day trial\n"
            "• open a support ticket\n\n"
            "Pick an action:"
        ),
        "menu": "Menu:",
        "cancelled": "Cancelled.",
        "btn_trial": "🧪 Trial request ({days} days)",
        "btn_ticket": "💬 Support / ticket",
        "btn_status": "ℹ️ My status",
        "btn_lang": "🌐 Language",
        "btn_buy": "💳 Buy / renew",
        "btn_cancel": "« Cancel",
        "btn_close_ticket": "🗑 Close ticket",
        "btn_menu": "« Menu",
        "btn_pay": "Pay",
        "choose_plan": "Choose a plan:",
        "plan_line": "{label} — ${usd}",
        "invoice_wait": "Creating invoice…",
        "invoice_fail": "Could not create invoice. Try later or contact support.",
        "invoice_text": (
            "<b>{label}</b> — ${usd}\n\n"
            "Pay via the button below.\n"
            "Invoice is valid for about an hour — we check status automatically."
        ),
        "invoice_no_heleket": "Payments are temporarily unavailable (Heleket not configured).",
        "buy_via_ticket": (
            "💳 <b>Buy / renew subscription</b>\n\n"
            "Plans:\n"
            "• 1 week — <b>$300</b>\n"
            "• 2 weeks — <b>$500</b>\n"
            "• 1 month — <b>$800</b>\n\n"
            "Online payment is not connected yet.\n"
            "To buy or renew, open a support ticket."
        ),
        "paid_ok": "✅ Payment received!\nPlan <b>{label}</b> active until <b>{exp}</b> UTC",
        "paid_expired": "Invoice expired. Create a new one.",
        "paid_fail": "Payment failed. Try again or contact support.",
        "sub_until": "✅ Subscription until <b>{exp}</b> UTC",
        "sub_expired": "❌ Subscription expired (<code>{exp}</code>)",
        "sub_none": "❌ No subscription",
        "trial_pending": "⏳ Trial application pending",
        "trial_done": "✅ Trial already used",
        "trial_never": "Trial not requested yet",
        "ticket_open": "Open ticket #{id}",
        "ticket_none": "No open tickets",
        "dash_login": "Panel login: <code>{user}</code>",
        "dash_none": "No panel account yet",
        "alert_has_sub": "You already have an active subscription",
        "alert_trial_pending": "Application already pending",
        "alert_trial_used": "Trial was already granted earlier",
        "trial_ask": (
            "Trial application ({days} days).\n\n"
            "⚠️ Before submitting, send the word <b>test</b> in forum PMs → <b>{pm}</b>.\n"
            "Without that the application will not be approved.\n\n"
            "Send a link to your forum profile (http/https):"
        ),
        "trial_bad_url": "Need a link like https://forum.example/user/...\nSend again:",
        "trial_blocked": "Cannot submit an application.",
        "trial_sent": (
            "Application #{id} sent. Wait for a decision.\n\n"
            "Reminder: forum PM to ({pm}) must contain the word <b>test</b>."
        ),
        "trial_group_fail": "Failed to post to support group: <code>{err}</code>",
        "trial_approved": (
            "✅ Trial approved for <b>{days}</b> days.\n"
            "Subscription until: <b>{exp}</b> UTC"
        ),
        "trial_panel": "Panel: {url}",
        "trial_creds": "Login: <code>{user}</code>\nPassword: <code>{pass}</code>",
        "trial_old_login": "Panel login: <code>{user}</code> (password unchanged)",
        "trial_rejected": "❌ Trial application rejected.",
        "ticket_opened": "Ticket <b>#{id}</b> opened.\nSend a message — it goes to the support chat:",
        "ticket_missing": "Ticket not found or closed.",
        "ticket_need_text": "Please send text.",
        "ticket_topic_err": "Topic error: {err}",
        "ticket_send_err": "Failed to send to group: {err}",
        "ticket_sent": "Sent to support. You can keep writing here.",
        "ticket_closed": "Ticket #{id} closed.",
        "ticket_closed_by_staff": "Ticket #{id} closed by support.",
        "ticket_create_fail": "Failed to create topic: {err}",
        "support_reply": "💬 Support reply (ticket #{id}):\n\n{body}",
        "no_access": "No access",
        "not_found": "Not found",
        "already_closed": "Already closed",
        "closed": "Closed",
    },
}


def get_lang(tg_id: int) -> Optional[str]:
    with db() as conn:
        row = conn.execute("SELECT lang FROM bot_user_lang WHERE tg_id=?", (tg_id,)).fetchone()
    if not row:
        return None
    lang = row["lang"]
    return lang if lang in T else None


def set_lang(tg_id: int, lang: str) -> None:
    if lang not in T:
        lang = "ru"
    with db() as conn:
        conn.execute(
            "INSERT INTO bot_user_lang (tg_id, lang) VALUES (?,?) "
            "ON CONFLICT(tg_id) DO UPDATE SET lang=excluded.lang",
            (tg_id, lang),
        )
        conn.commit()


def get_user_flow(tg_id: int) -> str:
    with db() as conn:
        row = conn.execute(
            "SELECT flow FROM bot_user_flow WHERE tg_id=?", (tg_id,)
        ).fetchone()
    return (row["flow"] if row else "") or ""


def set_user_flow(tg_id: int, flow: str) -> None:
    with db() as conn:
        if flow:
            conn.execute(
                "INSERT INTO bot_user_flow (tg_id, flow, updated_at) VALUES (?,?,datetime('now')) "
                "ON CONFLICT(tg_id) DO UPDATE SET flow=excluded.flow, updated_at=datetime('now')",
                (tg_id, flow),
            )
        else:
            conn.execute("DELETE FROM bot_user_flow WHERE tg_id=?", (tg_id,))
        conn.commit()


def t(tg_id: int, key: str, **kwargs) -> str:
    lang = get_lang(tg_id) or "ru"
    s = T.get(lang, T["ru"]).get(key) or T["ru"].get(key) or key
    if kwargs:
        try:
            return s.format(**kwargs)
        except Exception:
            return s
    return s


def lang_kb() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text="🇷🇺 Русский", callback_data="lang:ru"),
                InlineKeyboardButton(text="🇬🇧 English", callback_data="lang:en"),
            ]
        ]
    )


bot = Bot(token=BOT_TOKEN)
dp = Dispatcher(storage=MemoryStorage())

# runtime: message_thread_id топиков
TRIAL_TOPIC_ID: int = 0
PAYMENTS_TOPIC_ID: int = 0


class Form(StatesGroup):
    trial_forum = State()
    ticket_message = State()


# ─── DB ───────────────────────────────────────────────────────────────────────

def db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA busy_timeout=5000")
    return conn


def init_db() -> None:
    with db() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS subscriptions (
                tg_id INTEGER PRIMARY KEY,
                expires_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS dash_users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE COLLATE NOCASE,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'user',
                tg_id INTEGER NOT NULL UNIQUE,
                label TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            CREATE TABLE IF NOT EXISTS bot_trial_apps (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                tg_id INTEGER NOT NULL,
                tg_username TEXT NOT NULL DEFAULT '',
                forum_url TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending',
                reviewed_by INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                reviewed_at TEXT
            );
            CREATE TABLE IF NOT EXISTS bot_tickets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                tg_id INTEGER NOT NULL,
                tg_username TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'open',
                topic_id INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                closed_at TEXT
            );
            CREATE TABLE IF NOT EXISTS bot_ticket_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ticket_id INTEGER NOT NULL,
                from_tg_id INTEGER NOT NULL,
                is_staff INTEGER NOT NULL DEFAULT 0,
                body TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            CREATE TABLE IF NOT EXISTS bot_settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL DEFAULT ''
            );
            CREATE TABLE IF NOT EXISTS bot_user_lang (
                tg_id INTEGER PRIMARY KEY,
                lang TEXT NOT NULL DEFAULT 'ru'
            );
            CREATE TABLE IF NOT EXISTS bot_user_flow (
                tg_id INTEGER PRIMARY KEY,
                flow TEXT NOT NULL DEFAULT '',
                updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            CREATE TABLE IF NOT EXISTS bot_invoices (
                order_id TEXT PRIMARY KEY,
                tg_id INTEGER NOT NULL,
                tg_username TEXT NOT NULL DEFAULT '',
                plan_key TEXT NOT NULL,
                amount_usd INTEGER NOT NULL,
                uuid TEXT NOT NULL DEFAULT '',
                url TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'pending',
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                paid_at TEXT
            );
            """
        )
        try:
            conn.execute("ALTER TABLE bot_tickets ADD COLUMN topic_id INTEGER NOT NULL DEFAULT 0")
        except Exception:
            pass
        try:
            conn.execute("ALTER TABLE bot_invoices ADD COLUMN tg_username TEXT NOT NULL DEFAULT ''")
        except Exception:
            pass
        conn.commit()


def setting_get(key: str) -> str:
    with db() as conn:
        row = conn.execute("SELECT value FROM bot_settings WHERE key=?", (key,)).fetchone()
    return row["value"] if row else ""


def setting_set(key: str, value: str) -> None:
    with db() as conn:
        conn.execute(
            "INSERT INTO bot_settings (key, value) VALUES (?,?) "
            "ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            (key, value),
        )
        conn.commit()


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def is_admin(tg_id: int) -> bool:
    return tg_id in SUPPORT_ADMIN_IDS


def main_kb(tg_id: int) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text=t(tg_id, "btn_buy"), callback_data="buy:menu")],
            [InlineKeyboardButton(text=t(tg_id, "btn_trial", days=TRIAL_DAYS), callback_data="trial:start")],
            [InlineKeyboardButton(text=t(tg_id, "btn_ticket"), callback_data="ticket:start")],
            [InlineKeyboardButton(text=t(tg_id, "btn_status"), callback_data="status")],
            [InlineKeyboardButton(text=t(tg_id, "btn_lang"), callback_data="lang:menu")],
        ]
    )


def plan_label(tg_id: int, plan_key: str) -> str:
    plan = PLANS.get(plan_key) or {}
    lang = get_lang(tg_id) or "ru"
    return plan.get("label_en" if lang == "en" else "label_ru", plan_key)


def plans_kb(tg_id: int) -> InlineKeyboardMarkup:
    rows = []
    for key, plan in PLANS.items():
        rows.append(
            [
                InlineKeyboardButton(
                    text=t(tg_id, "plan_line", label=plan_label(tg_id, key), usd=plan["usd"]),
                    callback_data=f"buy:{key}",
                )
            ]
        )
    rows.append([InlineKeyboardButton(text=t(tg_id, "btn_menu"), callback_data="cancel")])
    return InlineKeyboardMarkup(inline_keyboard=rows)


def cancel_kb(tg_id: int) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[[InlineKeyboardButton(text=t(tg_id, "btn_cancel"), callback_data="cancel")]]
    )


def ticket_user_kb(tg_id: int, tid: int) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text=t(tg_id, "btn_close_ticket"), callback_data=f"ticket:close:{tid}")],
            [InlineKeyboardButton(text=t(tg_id, "btn_menu"), callback_data="cancel")],
        ]
    )


# ─── SUB / USERS ──────────────────────────────────────────────────────────────

def sub_row(tg_id: int) -> Optional[sqlite3.Row]:
    with db() as conn:
        return conn.execute(
            "SELECT expires_at FROM subscriptions WHERE tg_id=?", (tg_id,)
        ).fetchone()


def sub_active(tg_id: int) -> bool:
    row = sub_row(tg_id)
    if not row:
        return False
    try:
        return datetime.strptime(row["expires_at"], "%Y-%m-%d %H:%M:%S") > utcnow()
    except ValueError:
        return False


def grant_subscription(tg_id: int, days: int) -> str:
    with db() as conn:
        row = conn.execute(
            "SELECT expires_at FROM subscriptions WHERE tg_id=?", (tg_id,)
        ).fetchone()
        base = utcnow()
        if row:
            try:
                current = datetime.strptime(row["expires_at"], "%Y-%m-%d %H:%M:%S")
                base = max(current, base)
            except ValueError:
                pass
        new_exp = (base + timedelta(days=days)).strftime("%Y-%m-%d %H:%M:%S")
        conn.execute(
            "INSERT INTO subscriptions (tg_id, expires_at) VALUES (?,?) "
            "ON CONFLICT(tg_id) DO UPDATE SET expires_at=excluded.expires_at",
            (tg_id, new_exp),
        )
        conn.commit()
    return new_exp


def dash_user_by_tg(tg_id: int) -> Optional[sqlite3.Row]:
    with db() as conn:
        return conn.execute("SELECT * FROM dash_users WHERE tg_id=?", (tg_id,)).fetchone()


def make_username(_tg_id: int = 0, _tg_username: str = "") -> str:
    """Рандомный логин панели, без привязки к TG-нику."""
    alphabet = string.ascii_lowercase + string.digits
    with db() as conn:
        for _ in range(40):
            candidate = "u" + "".join(secrets.choice(alphabet) for _ in range(8))
            row = conn.execute(
                "SELECT 1 FROM dash_users WHERE username=? COLLATE NOCASE",
                (candidate,),
            ).fetchone()
            if not row:
                return candidate
    return "u" + secrets.token_hex(5)


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def gen_password(length: int = 10) -> str:
    alphabet = string.ascii_letters + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(length))


def ensure_dash_user(tg_id: int, tg_username: str = "", label: str = "") -> tuple[str, str, bool]:
    existing = dash_user_by_tg(tg_id)
    if existing:
        return existing["username"], "", False
    username = make_username()
    password = gen_password()
    with db() as conn:
        conn.execute(
            "INSERT INTO dash_users (username, password_hash, role, tg_id, label) VALUES (?,?,?,?,?)",
            (username, hash_password(password), "user", tg_id, label or "trial"),
        )
        conn.commit()
    return username, password, True


# ─── TRIAL ────────────────────────────────────────────────────────────────────

def trial_pending(tg_id: int) -> Optional[sqlite3.Row]:
    with db() as conn:
        return conn.execute(
            "SELECT * FROM bot_trial_apps WHERE tg_id=? AND status='pending' "
            "ORDER BY id DESC LIMIT 1",
            (tg_id,),
        ).fetchone()


def trial_ever_approved(tg_id: int) -> bool:
    with db() as conn:
        row = conn.execute(
            "SELECT 1 FROM bot_trial_apps WHERE tg_id=? AND status='approved' LIMIT 1",
            (tg_id,),
        ).fetchone()
    return bool(row)


def create_trial_app(tg_id: int, tg_username: str, forum_url: str) -> int:
    with db() as conn:
        cur = conn.execute(
            "INSERT INTO bot_trial_apps (tg_id, tg_username, forum_url, status) "
            "VALUES (?,?,?,'pending')",
            (tg_id, tg_username or "", forum_url),
        )
        conn.commit()
        return int(cur.lastrowid)


def get_trial_app(app_id: int) -> Optional[sqlite3.Row]:
    with db() as conn:
        return conn.execute("SELECT * FROM bot_trial_apps WHERE id=?", (app_id,)).fetchone()


def set_trial_status(app_id: int, status: str, admin_id: int) -> None:
    with db() as conn:
        conn.execute(
            "UPDATE bot_trial_apps SET status=?, reviewed_by=?, reviewed_at=datetime('now') WHERE id=?",
            (status, admin_id, app_id),
        )
        conn.commit()


# ─── TICKETS ──────────────────────────────────────────────────────────────────

def open_ticket(tg_id: int) -> Optional[sqlite3.Row]:
    with db() as conn:
        return conn.execute(
            "SELECT * FROM bot_tickets WHERE tg_id=? AND status='open' ORDER BY id DESC LIMIT 1",
            (tg_id,),
        ).fetchone()


def create_ticket(tg_id: int, tg_username: str) -> int:
    with db() as conn:
        cur = conn.execute(
            "INSERT INTO bot_tickets (tg_id, tg_username, status, topic_id) VALUES (?,?, 'open', 0)",
            (tg_id, tg_username or ""),
        )
        conn.commit()
        return int(cur.lastrowid)


def set_ticket_topic(ticket_id: int, topic_id: int) -> None:
    with db() as conn:
        conn.execute("UPDATE bot_tickets SET topic_id=? WHERE id=?", (topic_id, ticket_id))
        conn.commit()


def get_ticket(ticket_id: int) -> Optional[sqlite3.Row]:
    with db() as conn:
        return conn.execute("SELECT * FROM bot_tickets WHERE id=?", (ticket_id,)).fetchone()


def get_ticket_by_topic(topic_id: int) -> Optional[sqlite3.Row]:
    with db() as conn:
        return conn.execute(
            "SELECT * FROM bot_tickets WHERE topic_id=? AND status='open' ORDER BY id DESC LIMIT 1",
            (topic_id,),
        ).fetchone()


def close_ticket(ticket_id: int) -> None:
    with db() as conn:
        conn.execute(
            "UPDATE bot_tickets SET status='closed', closed_at=datetime('now') WHERE id=?",
            (ticket_id,),
        )
        conn.commit()


def add_ticket_message(ticket_id: int, from_tg_id: int, body: str, is_staff: bool) -> int:
    with db() as conn:
        cur = conn.execute(
            "INSERT INTO bot_ticket_messages (ticket_id, from_tg_id, is_staff, body) VALUES (?,?,?,?)",
            (ticket_id, from_tg_id, 1 if is_staff else 0, body),
        )
        conn.commit()
        return int(cur.lastrowid)


def fmt_user(tg_id: int, username: str = "") -> str:
    uname = f"@{username}" if username else "—"
    return f"{uname} (<code>{tg_id}</code>)"


# ─── FORUM TOPICS ─────────────────────────────────────────────────────────────

def reset_open_ticket_topics() -> int:
    with db() as conn:
        cur = conn.execute(
            "UPDATE bot_tickets SET topic_id=0 WHERE status='open' AND topic_id!=0"
        )
        conn.commit()
        return int(cur.rowcount or 0)


def sync_support_group() -> bool:
    """Если SUPPORT_GROUP_ID сменился — сбросить кэш топиков (иначе thread not found)."""
    global TRIAL_TOPIC_ID, PAYMENTS_TOPIC_ID
    if not SUPPORT_GROUP_ID:
        return False
    saved = setting_get("support_group_id")
    current = str(SUPPORT_GROUP_ID)
    if saved == current:
        return False

    print(f"[bot] SUPPORT_GROUP_ID changed ({saved or '∅'} → {current}), resetting topic cache")
    setting_set("support_group_id", current)
    setting_set("trial_topic_id", "0")
    setting_set("payments_topic_id", "0")
    TRIAL_TOPIC_ID = 0
    PAYMENTS_TOPIC_ID = 0
    n = reset_open_ticket_topics()
    if n:
        print(f"[bot] reset topic_id on {n} open ticket(s)")
    return True


async def ensure_trial_topic(*, force_new: bool = False) -> int:
    global TRIAL_TOPIC_ID
    if not SUPPORT_GROUP_ID:
        raise RuntimeError("SUPPORT_GROUP_ID не задан")
    sync_support_group()

    if not force_new and TRIAL_TOPIC_ID_CFG > 0:
        TRIAL_TOPIC_ID = TRIAL_TOPIC_ID_CFG
        setting_set("trial_topic_id", str(TRIAL_TOPIC_ID))
        return TRIAL_TOPIC_ID

    if not force_new:
        saved = setting_get("trial_topic_id")
        if saved.isdigit() and int(saved) > 0:
            TRIAL_TOPIC_ID = int(saved)
            return TRIAL_TOPIC_ID

    topic = await bot.create_forum_topic(
        chat_id=SUPPORT_GROUP_ID,
        name=TRIAL_TOPIC_NAME[:128],
    )
    TRIAL_TOPIC_ID = int(topic.message_thread_id)
    setting_set("trial_topic_id", str(TRIAL_TOPIC_ID))
    await bot.send_message(
        SUPPORT_GROUP_ID,
        "Сюда падают заявки на тест.\n"
        "Проверяйте ЛС на форуме (слово <b>test</b>) и жмите кнопки под заявкой.",
        message_thread_id=TRIAL_TOPIC_ID,
        parse_mode="HTML",
    )
    return TRIAL_TOPIC_ID


async def ensure_payments_topic(*, force_new: bool = False) -> int:
    global PAYMENTS_TOPIC_ID
    if not SUPPORT_GROUP_ID:
        raise RuntimeError("SUPPORT_GROUP_ID не задан")
    sync_support_group()

    if not force_new and PAYMENTS_TOPIC_ID_CFG > 0:
        PAYMENTS_TOPIC_ID = PAYMENTS_TOPIC_ID_CFG
        setting_set("payments_topic_id", str(PAYMENTS_TOPIC_ID))
        return PAYMENTS_TOPIC_ID

    if not force_new:
        saved = setting_get("payments_topic_id")
        if saved.isdigit() and int(saved) > 0:
            PAYMENTS_TOPIC_ID = int(saved)
            return PAYMENTS_TOPIC_ID

    topic = await bot.create_forum_topic(
        chat_id=SUPPORT_GROUP_ID,
        name=PAYMENTS_TOPIC_NAME[:128],
    )
    PAYMENTS_TOPIC_ID = int(topic.message_thread_id)
    setting_set("payments_topic_id", str(PAYMENTS_TOPIC_ID))
    await bot.send_message(
        SUPPORT_GROUP_ID,
        "Сюда падают уведомления об успешных оплатах подписки (Heleket).",
        message_thread_id=PAYMENTS_TOPIC_ID,
    )
    print(f"[bot] payments topic id={PAYMENTS_TOPIC_ID} — добавь PAYMENTS_TOPIC_ID={PAYMENTS_TOPIC_ID} в bot_config.py")
    return PAYMENTS_TOPIC_ID


def _is_thread_not_found(err: BaseException) -> bool:
    text = str(err).lower()
    return "message thread not found" in text or "thread not found" in text


async def post_to_topic(topic_id: int, text: str, reply_markup: InlineKeyboardMarkup | None = None) -> None:
    await bot.send_message(
        SUPPORT_GROUP_ID,
        text,
        message_thread_id=topic_id,
        parse_mode="HTML",
        reply_markup=reply_markup,
    )


async def close_topic_safe(topic_id: int) -> None:
    if topic_id <= 0:
        return
    try:
        await bot.close_forum_topic(chat_id=SUPPORT_GROUP_ID, message_thread_id=topic_id)
    except Exception:
        pass


async def create_ticket_topic(ticket_id: int, tg_id: int, tg_username: str) -> int:
    if not SUPPORT_GROUP_ID:
        raise RuntimeError("Сначала укажи SUPPORT_GROUP_ID в bot_config.py (напиши /chatid в группе)")
    name = f"#{ticket_id} · @{tg_username}" if tg_username else f"#{ticket_id} · {tg_id}"
    name = name[:128]
    topic = await bot.create_forum_topic(chat_id=SUPPORT_GROUP_ID, name=name)
    topic_id = int(topic.message_thread_id)
    set_ticket_topic(ticket_id, topic_id)
    await bot.send_message(
        SUPPORT_GROUP_ID,
        f"💬 Тикет <b>#{ticket_id}</b>\n"
        f"Юзер: {fmt_user(tg_id, tg_username)}\n\n"
        "Пишите сюда — ответ уйдёт пользователю в ЛС.\n"
        "Закрыть: /close",
        message_thread_id=topic_id,
        parse_mode="HTML",
        reply_markup=InlineKeyboardMarkup(
            inline_keyboard=[
                [InlineKeyboardButton(text="🗑 Закрыть тикет", callback_data=f"ticket:close:{ticket_id}")]
            ]
        ),
    )
    return topic_id


# ─── HELEKET ──────────────────────────────────────────────────────────────────

def heleket_configured() -> bool:
    return bool(HELEKET_MERCHANT and HELEKET_API_KEY) and not HELEKET_MERCHANT.startswith("YOUR_")


def heleket_sign_body(body_str: str) -> str:
    b64 = base64.b64encode(body_str.encode("utf-8")).decode("ascii")
    return hashlib.md5((b64 + HELEKET_API_KEY).encode("utf-8")).hexdigest()


async def heleket_post(path: str, payload: dict) -> dict:
    if not heleket_configured():
        raise RuntimeError("Heleket not configured")
    body_str = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    headers = {
        "merchant": HELEKET_MERCHANT,
        "sign": heleket_sign_body(body_str),
        "Content-Type": "application/json",
    }
    url = f"{HELEKET_API}{path}"
    async with aiohttp.ClientSession() as session:
        async with session.post(
            url,
            data=body_str.encode("utf-8"),
            headers=headers,
            timeout=aiohttp.ClientTimeout(total=30),
        ) as resp:
            data = await resp.json(content_type=None)
            if not isinstance(data, dict):
                raise RuntimeError(f"Heleket bad response: {data}")
            if data.get("state") != 0:
                raise RuntimeError(f"Heleket error HTTP {resp.status}: {data}")
            return data


async def heleket_create_invoice(amount_usd: int, order_id: str, plan_key: str) -> dict:
    payload: dict[str, Any] = {
        "amount": f"{float(amount_usd):.2f}",
        "currency": "USD",
        "order_id": order_id,
        "lifetime": 3600,
        "is_payment_multiple": False,
        "additional_data": plan_key,
    }
    if HELEKET_CALLBACK_URL:
        payload["url_callback"] = HELEKET_CALLBACK_URL
    data = await heleket_post("/payment", payload)
    return data.get("result") or {}


async def heleket_payment_info(*, uuid: str = "", order_id: str = "") -> dict:
    payload: dict[str, Any] = {}
    if uuid:
        payload["uuid"] = uuid
    if order_id:
        payload["order_id"] = order_id
    data = await heleket_post("/payment/info", payload)
    return data.get("result") or {}


def save_invoice(
    order_id: str,
    tg_id: int,
    plan_key: str,
    amount_usd: int,
    uuid: str,
    url: str,
    tg_username: str = "",
) -> None:
    with db() as conn:
        conn.execute(
            "INSERT INTO bot_invoices (order_id, tg_id, tg_username, plan_key, amount_usd, uuid, url, status) "
            "VALUES (?,?,?,?,?,?,?, 'pending')",
            (order_id, tg_id, tg_username or "", plan_key, amount_usd, uuid, url),
        )
        conn.commit()


def get_invoice(order_id: str) -> Optional[sqlite3.Row]:
    with db() as conn:
        return conn.execute("SELECT * FROM bot_invoices WHERE order_id=?", (order_id,)).fetchone()


def set_invoice_status(order_id: str, status: str, paid: bool = False) -> None:
    with db() as conn:
        if paid:
            conn.execute(
                "UPDATE bot_invoices SET status=?, paid_at=datetime('now') WHERE order_id=?",
                (status, order_id),
            )
        else:
            conn.execute(
                "UPDATE bot_invoices SET status=? WHERE order_id=? AND status!='paid'",
                (status, order_id),
            )
        conn.commit()


async def notify_payment_success(
    *,
    tg_id: int,
    username: str,
    plan_key: str,
    amount: str,
    order_id: str,
    uuid: str,
    expires: str,
    dash_login: str,
) -> None:
    plan = PLANS.get(plan_key, {})
    label = plan.get("label_ru", plan_key)
    text = (
        f"✅ <b>Оплата получена</b>\n"
        f"TG: {fmt_user(tg_id, username)}\n"
        f"Тариф: <b>{label}</b> (${plan.get('usd', '?')})\n"
        f"Сумма: <b>{amount}</b>\n"
        f"До: <b>{expires}</b> UTC\n"
        f"Логин: <code>{dash_login}</code>\n"
        f"order: <code>{order_id}</code>\n"
        f"uuid: <code>{uuid}</code>"
    )
    try:
        thread_id = await ensure_payments_topic()
        try:
            await post_to_topic(thread_id, text)
        except Exception as e:
            if _is_thread_not_found(e):
                thread_id = await ensure_payments_topic(force_new=True)
                await post_to_topic(thread_id, text)
            else:
                raise
    except Exception as e:
        print(f"[bot] payment topic notify failed: {e}")


async def finalize_paid_invoice(order_id: str, info: dict) -> bool:
    """Grant sub + notify. Returns True if this call newly finalized payment."""
    row = get_invoice(order_id)
    if not row:
        return False
    if (row["status"] or "").lower() == "paid":
        return False
    payment_status = (info.get("payment_status") or info.get("status") or "").lower()
    if payment_status not in ("paid", "paid_over"):
        return False

    tg_id = int(row["tg_id"])
    plan_key = row["plan_key"]
    plan = PLANS.get(plan_key)
    if not plan:
        return False

    set_invoice_status(order_id, "paid", paid=True)
    expires = grant_subscription(tg_id, int(plan["days"]))
    login, password, is_new = ensure_dash_user(tg_id, label=f"paid:{plan_key}")
    amount = str(info.get("amount") or row["amount_usd"])
    currency = str(info.get("currency") or "USD")
    uuid = str(info.get("uuid") or row["uuid"] or "")
    username = ""
    try:
        username = row["tg_username"] or ""
    except (KeyError, IndexError):
        username = ""
    if not username:
        with db() as conn:
            trow = conn.execute(
                "SELECT tg_username FROM bot_tickets WHERE tg_id=? ORDER BY id DESC LIMIT 1",
                (tg_id,),
            ).fetchone()
            if trow:
                username = trow["tg_username"] or ""
            if not username:
                arow = conn.execute(
                    "SELECT tg_username FROM bot_trial_apps WHERE tg_id=? ORDER BY id DESC LIMIT 1",
                    (tg_id,),
                ).fetchone()
                if arow:
                    username = arow["tg_username"] or ""

    label = plan_label(tg_id, plan_key)
    try:
        await bot.send_message(
            tg_id,
            t(tg_id, "paid_ok", label=label, exp=expires),
            parse_mode="HTML",
            reply_markup=main_kb(tg_id),
        )
        lines = []
        if PANEL_URL:
            lines.append(t(tg_id, "trial_panel", url=PANEL_URL))
        if is_new and password:
            lines.append(t(tg_id, "trial_creds", user=login, **{"pass": password}))
        else:
            lines.append(t(tg_id, "trial_old_login", user=login))
        if lines:
            await bot.send_message(tg_id, "\n".join(lines), parse_mode="HTML")
    except Exception as e:
        print(f"[bot] user paid notify failed: {e}")

    await notify_payment_success(
        tg_id=tg_id,
        username=username,
        plan_key=plan_key,
        amount=f"{amount} {currency}",
        order_id=order_id,
        uuid=uuid,
        expires=expires,
        dash_login=login,
    )
    return True


async def poll_invoice_until_done(order_id: str, uuid: str, tg_id: int) -> None:
    """Poll Heleket ~70 minutes."""
    delays = [20, 30, 45, 60] + [90] * 40
    for delay in delays:
        await asyncio.sleep(delay)
        try:
            info = await heleket_payment_info(uuid=uuid, order_id=order_id)
        except Exception as e:
            print(f"[bot] poll invoice {order_id}: {e}")
            continue

        payment_status = (info.get("payment_status") or info.get("status") or "").lower()
        if payment_status in ("paid", "paid_over"):
            await finalize_paid_invoice(order_id, info)
            return
        if payment_status in (
            "cancel",
            "fail",
            "wrong_amount",
            "system_fail",
            "refund_process",
            "refund_fail",
            "refund_paid",
        ):
            set_invoice_status(order_id, payment_status)
            try:
                await bot.send_message(tg_id, t(tg_id, "paid_fail"), reply_markup=main_kb(tg_id))
            except Exception:
                pass
            return
        if payment_status == "expired":
            set_invoice_status(order_id, "expired")
            try:
                await bot.send_message(tg_id, t(tg_id, "paid_expired"), reply_markup=main_kb(tg_id))
            except Exception:
                pass
            return

    inv = get_invoice(order_id)
    if inv and (inv["status"] or "") != "paid":
        set_invoice_status(order_id, "expired")
        try:
            await bot.send_message(tg_id, t(tg_id, "paid_expired"), reply_markup=main_kb(tg_id))
        except Exception:
            pass


# ─── HANDLERS: USER DM ────────────────────────────────────────────────────────

@dp.message(Command("chatid"))
async def cmd_chatid(message: Message):
    """Работает в ЛС и в группе — пришли id чата."""
    chat = message.chat
    thread = message.message_thread_id
    lines = [
        f"chat_id: <code>{chat.id}</code>",
        f"type: <code>{chat.type}</code>",
        f"title: <code>{chat.title or '—'}</code>",
        f"is_forum: <code>{getattr(chat, 'is_forum', False)}</code>",
    ]
    if thread:
        lines.append(f"topic_id (thread): <code>{thread}</code>")
    await message.reply("\n".join(lines), parse_mode="HTML")


@dp.message(CommandStart(), F.chat.type == "private")
async def cmd_start(message: Message, state: FSMContext):
    await state.clear()
    uid = message.from_user.id
    set_user_flow(uid, "")
    if get_lang(uid) is None:
        await message.answer(T["ru"]["choose_lang"], reply_markup=lang_kb())
        return
    await message.answer(
        t(uid, "hello", days=TRIAL_DAYS),
        reply_markup=main_kb(uid),
    )


@dp.message(Command("menu"), F.chat.type == "private")
async def cmd_menu(message: Message, state: FSMContext):
    await state.clear()
    uid = message.from_user.id
    set_user_flow(uid, "")
    if get_lang(uid) is None:
        await message.answer(T["ru"]["choose_lang"], reply_markup=lang_kb())
        return
    await message.answer(t(uid, "menu"), reply_markup=main_kb(uid))


@dp.message(Command("lang"), F.chat.type == "private")
async def cmd_lang(message: Message, state: FSMContext):
    await state.clear()
    await message.answer(t(message.from_user.id, "choose_lang"), reply_markup=lang_kb())


@dp.callback_query(F.data == "lang:menu")
async def cb_lang_menu(call: CallbackQuery, state: FSMContext):
    await state.clear()
    await call.message.edit_text(t(call.from_user.id, "choose_lang"), reply_markup=lang_kb())
    await call.answer()


@dp.callback_query(F.data.startswith("lang:") & ~F.data.endswith(":menu"))
async def cb_set_lang(call: CallbackQuery, state: FSMContext):
    await state.clear()
    lang = call.data.split(":", 1)[1]
    if lang not in T:
        await call.answer("?")
        return
    uid = call.from_user.id
    set_lang(uid, lang)
    await call.message.edit_text(
        t(uid, "lang_saved") + "\n\n" + t(uid, "hello", days=TRIAL_DAYS),
        reply_markup=main_kb(uid),
    )
    await call.answer()


@dp.callback_query(F.data == "cancel")
async def cb_cancel(call: CallbackQuery, state: FSMContext):
    await state.clear()
    uid = call.from_user.id
    set_user_flow(uid, "")
    if call.message and call.message.chat.type == "private":
        await call.message.edit_text(t(uid, "cancelled"), reply_markup=main_kb(uid))
    await call.answer()


@dp.callback_query(F.data == "status")
async def cb_status(call: CallbackQuery):
    uid = call.from_user.id
    row = sub_row(uid)
    if row and sub_active(uid):
        sub_text = t(uid, "sub_until", exp=row["expires_at"])
    elif row:
        sub_text = t(uid, "sub_expired", exp=row["expires_at"])
    else:
        sub_text = t(uid, "sub_none")

    pending = trial_pending(uid)
    trial_text = t(uid, "trial_pending") if pending else (
        t(uid, "trial_done") if trial_ever_approved(uid) else t(uid, "trial_never")
    )
    ticket = open_ticket(uid)
    ticket_text = t(uid, "ticket_open", id=ticket["id"]) if ticket else t(uid, "ticket_none")
    dash = dash_user_by_tg(uid)
    dash_text = t(uid, "dash_login", user=dash["username"]) if dash else t(uid, "dash_none")

    await call.message.edit_text(
        f"{sub_text}\n{trial_text}\n{ticket_text}\n{dash_text}",
        reply_markup=main_kb(uid),
        parse_mode="HTML",
    )
    await call.answer()


# ─── BUY / HELEKET ────────────────────────────────────────────────────────────

@dp.callback_query(F.data == "buy:menu")
async def buy_menu(call: CallbackQuery, state: FSMContext):
    await state.clear()
    uid = call.from_user.id
    # Heleket пока не подключен — только через тикет
    kb = InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text=t(uid, "btn_ticket"), callback_data="ticket:start")],
            [InlineKeyboardButton(text=t(uid, "btn_menu"), callback_data="cancel")],
        ]
    )
    await call.message.edit_text(
        t(uid, "buy_via_ticket"),
        reply_markup=kb,
        parse_mode="HTML",
    )
    await call.answer()


@dp.callback_query(F.data.startswith("buy:") & ~F.data.endswith(":menu"))
async def buy_plan(call: CallbackQuery, state: FSMContext):
    """Heleket выключен — редирект на тикет."""
    await state.clear()
    uid = call.from_user.id
    kb = InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text=t(uid, "btn_ticket"), callback_data="ticket:start")],
            [InlineKeyboardButton(text=t(uid, "btn_menu"), callback_data="cancel")],
        ]
    )
    await call.message.edit_text(
        t(uid, "buy_via_ticket"),
        reply_markup=kb,
        parse_mode="HTML",
    )
    await call.answer()


# ─── TRIAL ────────────────────────────────────────────────────────────────────

@dp.callback_query(F.data == "trial:start")
async def trial_start(call: CallbackQuery, state: FSMContext):
    uid = call.from_user.id
    if sub_active(uid):
        await call.answer(t(uid, "alert_has_sub"), show_alert=True)
        return
    if trial_pending(uid):
        await call.answer(t(uid, "alert_trial_pending"), show_alert=True)
        return
    if trial_ever_approved(uid):
        await call.answer(t(uid, "alert_trial_used"), show_alert=True)
        return

    await state.set_state(Form.trial_forum)
    set_user_flow(uid, "trial_forum")
    await call.message.edit_text(
        t(uid, "trial_ask", days=TRIAL_DAYS, pm=FORUM_PM_TO),
        reply_markup=cancel_kb(uid),
        parse_mode="HTML",
    )
    await call.answer()


async def submit_trial_application(message: Message, state: FSMContext, url: str) -> None:
    uid = message.from_user.id
    uname = message.from_user.username or ""
    try:
        if trial_pending(uid) or trial_ever_approved(uid) or sub_active(uid):
            await state.clear()
            set_user_flow(uid, "")
            await message.answer(t(uid, "trial_blocked"), reply_markup=main_kb(uid))
            return

        app_id = create_trial_app(uid, uname, url)
        await state.clear()
        set_user_flow(uid, "")
        await message.answer(
            t(uid, "trial_sent", id=app_id, pm=FORUM_PM_TO),
            reply_markup=main_kb(uid),
            parse_mode="HTML",
        )
    except Exception as e:
        print(f"[bot] submit_trial db/reply failed: {e}")
        await message.answer(
            t(uid, "trial_group_fail", err=e),
            reply_markup=main_kb(uid),
            parse_mode="HTML",
        )
        return

    kb = InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text="✅ Одобрить", callback_data=f"trial:ok:{app_id}"),
                InlineKeyboardButton(text="❌ Отклонить", callback_data=f"trial:no:{app_id}"),
            ]
        ]
    )
    text = (
        "🧪 <b>Заявка на тест</b>\n"
        f"ID: <code>#{app_id}</code>\n"
        f"Юзер: {fmt_user(uid, uname)}\n"
        f"Форум: {url}\n"
        f"Проверь ЛС: слово <b>test</b> → {FORUM_PM_TO}\n"
        f"Срок: {TRIAL_DAYS} дн."
    )
    try:
        await ensure_trial_topic()
        try:
            await post_to_topic(TRIAL_TOPIC_ID, text, reply_markup=kb)
        except Exception as e:
            if _is_thread_not_found(e):
                await ensure_trial_topic(force_new=True)
                await post_to_topic(TRIAL_TOPIC_ID, text, reply_markup=kb)
            else:
                raise
    except Exception as e:
        print(f"[bot] trial topic post failed: {e}")
        await message.answer(t(uid, "trial_group_fail", err=e), parse_mode="HTML")


@dp.message(Form.trial_forum, F.chat.type == "private")
async def trial_forum_url(message: Message, state: FSMContext):
    uid = message.from_user.id
    url = (message.text or "").strip()
    if not URL_RE.match(url):
        await message.answer(
            t(uid, "trial_bad_url"),
            reply_markup=cancel_kb(uid),
        )
        return
    await submit_trial_application(message, state, url)


@dp.message(F.chat.type == "private", F.text.regexp(r"(?i)^https?://\S+$"))
async def trial_forum_url_no_state(message: Message, state: FSMContext):
    """Если бот рестартнулся — FSM пропал, но flow в БД остался."""
    uid = message.from_user.id
    current = await state.get_state()
    if current == Form.ticket_message.state:
        return
    if get_user_flow(uid) != "trial_forum" and current != Form.trial_forum.state:
        return
    url = (message.text or "").strip()
    await submit_trial_application(message, state, url)


@dp.callback_query(F.data.startswith("trial:ok:"))
async def trial_approve(call: CallbackQuery):
    if not is_admin(call.from_user.id):
        await call.answer("Нет доступа", show_alert=True)
        return
    app_id = int(call.data.split(":")[-1])
    app = get_trial_app(app_id)
    if not app:
        await call.answer("Заявка не найдена", show_alert=True)
        return
    if app["status"] != "pending":
        await call.answer(f"Уже обработана: {app['status']}", show_alert=True)
        return

    uid = int(app["tg_id"])
    uname = app["tg_username"] or ""
    set_trial_status(app_id, "approved", call.from_user.id)
    username, password, created = ensure_dash_user(uid, label="trial")
    exp = grant_subscription(uid, TRIAL_DAYS)

    try:
        await call.message.edit_text(
            (call.message.html_text or call.message.text or "")
            + f"\n\n✅ Одобрено <code>{call.from_user.id}</code>\nДо: <code>{exp}</code>",
            parse_mode="HTML",
        )
    except Exception:
        pass
    await call.answer("Одобрено")

    lines = [
        t(uid, "trial_approved", days=TRIAL_DAYS, exp=exp),
    ]
    if PANEL_URL:
        lines.append(t(uid, "trial_panel", url=PANEL_URL))
    if created:
        lines.append(t(uid, "trial_creds", user=username, **{"pass": password}))
    else:
        lines.append(t(uid, "trial_old_login", user=username))
    try:
        await bot.send_message(uid, "\n".join(lines), parse_mode="HTML")
    except Exception:
        pass


@dp.callback_query(F.data.startswith("trial:no:"))
async def trial_reject(call: CallbackQuery):
    if not is_admin(call.from_user.id):
        await call.answer(t(call.from_user.id, "no_access"), show_alert=True)
        return
    app_id = int(call.data.split(":")[-1])
    app = get_trial_app(app_id)
    if not app:
        await call.answer("Заявка не найдена", show_alert=True)
        return
    if app["status"] != "pending":
        await call.answer(f"Уже обработана: {app['status']}", show_alert=True)
        return

    set_trial_status(app_id, "rejected", call.from_user.id)
    try:
        await call.message.edit_text(
            (call.message.html_text or call.message.text or "")
            + f"\n\n❌ Отклонено <code>{call.from_user.id}</code>",
            parse_mode="HTML",
        )
    except Exception:
        pass
    await call.answer("Отклонено")
    uid = int(app["tg_id"])
    try:
        await bot.send_message(uid, t(uid, "trial_rejected"), reply_markup=main_kb(uid))
    except Exception:
        pass


# ─── TICKETS (user DM) ───────────────────────────────────────────────────────

@dp.callback_query(F.data == "ticket:start")
async def ticket_start(call: CallbackQuery, state: FSMContext):
    uid = call.from_user.id
    uname = call.from_user.username or ""
    ticket = open_ticket(uid)
    created_new = False
    if not ticket:
        tid = create_ticket(uid, uname)
        created_new = True
    else:
        tid = int(ticket["id"])

    topic_id = int(ticket["topic_id"]) if ticket and ticket["topic_id"] else 0
    if created_new or topic_id <= 0:
        try:
            topic_id = await create_ticket_topic(tid, uid, uname)
        except Exception as e:
            await call.answer(t(uid, "ticket_create_fail", err=e), show_alert=True)
            return

    await state.set_state(Form.ticket_message)
    await state.update_data(ticket_id=tid, topic_id=topic_id)
    set_user_flow(uid, "ticket_message")
    await call.message.edit_text(
        t(uid, "ticket_opened", id=tid),
        reply_markup=ticket_user_kb(uid, tid),
        parse_mode="HTML",
    )
    await call.answer()


@dp.message(Form.ticket_message, F.chat.type == "private")
async def ticket_user_message(message: Message, state: FSMContext):
    uid = message.from_user.id
    data = await state.get_data()
    tid = int(data.get("ticket_id") or 0)
    ticket = get_ticket(tid) if tid else None
    if not ticket or ticket["status"] != "open" or int(ticket["tg_id"]) != uid:
        await state.clear()
        await message.answer(t(uid, "ticket_missing"), reply_markup=main_kb(uid))
        return

    body = (message.text or message.caption or "").strip()
    if not body:
        await message.answer(t(uid, "ticket_need_text"))
        return

    topic_id = int(ticket["topic_id"] or 0)
    if topic_id <= 0:
        try:
            topic_id = await create_ticket_topic(tid, uid, message.from_user.username or "")
        except Exception as e:
            await message.answer(t(uid, "ticket_topic_err", err=e))
            return

    add_ticket_message(tid, uid, body, is_staff=False)
    text = f"👤 <b>Юзер</b> {fmt_user(uid, message.from_user.username or '')}:\n\n{body}"
    try:
        await post_to_topic(topic_id, text)
    except Exception as e:
        if _is_thread_not_found(e):
            try:
                topic_id = await create_ticket_topic(tid, uid, message.from_user.username or "")
                await post_to_topic(topic_id, text)
                await state.update_data(topic_id=topic_id)
            except Exception as e2:
                await message.answer(t(uid, "ticket_send_err", err=e2))
                return
        else:
            await message.answer(t(uid, "ticket_send_err", err=e))
            return

    await message.answer(
        t(uid, "ticket_sent"),
        reply_markup=ticket_user_kb(uid, tid),
    )


@dp.callback_query(F.data.startswith("ticket:close:"))
async def ticket_close(call: CallbackQuery, state: FSMContext):
    tid = int(call.data.split(":")[-1])
    ticket = get_ticket(tid)
    if not ticket:
        await call.answer(t(call.from_user.id, "not_found"), show_alert=True)
        return
    uid = call.from_user.id
    owner = int(ticket["tg_id"])
    in_group = call.message and call.message.chat.id == SUPPORT_GROUP_ID
    if not is_admin(uid) and owner != uid and not in_group:
        await call.answer(t(uid, "no_access"), show_alert=True)
        return
    if ticket["status"] != "open":
        await call.answer(t(uid, "already_closed"), show_alert=True)
        return

    close_ticket(tid)
    await state.clear()
    set_user_flow(owner, "")
    await close_topic_safe(int(ticket["topic_id"] or 0))
    await call.answer(t(uid, "closed"))

    try:
        if call.message and call.message.chat.type == "private":
            await call.message.edit_text(t(owner, "ticket_closed", id=tid), reply_markup=main_kb(owner))
        elif call.message:
            await call.message.answer(t(owner, "ticket_closed", id=tid))
    except Exception:
        pass

    try:
        await bot.send_message(
            owner,
            t(owner, "ticket_closed", id=tid),
            reply_markup=main_kb(owner),
        )
    except Exception:
        pass


@dp.message(F.chat.type == "private")
async def private_fallback(message: Message, state: FSMContext):
    """Любое необработанное ЛС — не молчим."""
    if message.text and message.text.startswith("/"):
        return
    uid = message.from_user.id if message.from_user else 0
    if not uid:
        return
    flow = get_user_flow(uid)
    current = await state.get_state()
    if flow == "trial_forum" or current == Form.trial_forum.state:
        await message.answer(
            t(uid, "trial_bad_url"),
            reply_markup=cancel_kb(uid),
        )
        return
    if flow == "ticket_message" or current == Form.ticket_message.state:
        return
    if get_lang(uid) is None:
        await message.answer(T["ru"]["choose_lang"], reply_markup=lang_kb())
        return
    await message.answer(t(uid, "menu"), reply_markup=main_kb(uid))


# ─── STAFF REPLIES IN FORUM TOPICS ────────────────────────────────────────────

def _is_support_group(message: Message) -> bool:
    return bool(SUPPORT_GROUP_ID) and message.chat and message.chat.id == SUPPORT_GROUP_ID


@dp.message(Command("close"), F.chat.type.in_({"group", "supergroup"}))
async def cmd_close_in_topic(message: Message):
    if not _is_support_group(message):
        return
    thread_id = message.message_thread_id
    if not thread_id:
        return
    ticket = get_ticket_by_topic(int(thread_id))
    if not ticket:
        await message.reply("Это не топик открытого тикета.")
        return
    if not is_admin(message.from_user.id):
        await message.reply("Закрывать могут только SUPPORT_ADMIN_IDS.")
        return
    close_ticket(int(ticket["id"]))
    await close_topic_safe(int(thread_id))
    await message.reply(f"Тикет #{ticket['id']} закрыт.")
    try:
        await bot.send_message(
            int(ticket["tg_id"]),
            t(int(ticket["tg_id"]), "ticket_closed_by_staff", id=ticket["id"]),
            reply_markup=main_kb(int(ticket["tg_id"])),
        )
    except Exception:
        pass


@dp.message(F.chat.type.in_({"group", "supergroup"}))
async def staff_topic_message(message: Message):
    """Ответ админа в топике тикета → ЛС юзеру."""
    if not _is_support_group(message):
        return
    if not message.from_user or message.from_user.is_bot:
        return

    thread_id = int(message.message_thread_id or 0)
    if thread_id <= 0:
        return
    if TRIAL_TOPIC_ID and thread_id == TRIAL_TOPIC_ID:
        return
    if PAYMENTS_TOPIC_ID and thread_id == PAYMENTS_TOPIC_ID:
        return
    if message.text and message.text.startswith("/"):
        return

    # service / пустые
    body = (message.text or message.caption or "").strip()
    if not body:
        return

    ticket = get_ticket_by_topic(thread_id)
    if not ticket:
        # тихий выход, чтобы не спамить General / чужие топики
        print(f"[staff] no open ticket for topic={thread_id} chat={message.chat.id}")
        return

    # Юзер в группу не пишет — сообщения юзера постит бот.
    # НЕ сравниваем from_user с ticket.tg_id: иначе самотест админа ломается.

    tid = int(ticket["id"])
    add_ticket_message(tid, message.from_user.id, body, is_staff=True)
    try:
        await bot.send_message(
            int(ticket["tg_id"]),
            t(int(ticket["tg_id"]), "support_reply", id=tid, body=body),
            reply_markup=ticket_user_kb(int(ticket["tg_id"]), tid),
        )
        try:
            await message.reply("✅ Отправлено юзеру")
        except Exception:
            pass
        print(f"[staff] ticket #{tid} → user {ticket['tg_id']} ok")
    except Exception as e:
        print(f"[staff] deliver fail ticket #{tid}: {e}")
        try:
            await message.reply(
                f"❌ Не дошло юзеру: <code>{e}</code>\n"
                "Юзер должен нажать /start у бота.",
                parse_mode="HTML",
            )
        except Exception:
            pass


# ─── MAIN ─────────────────────────────────────────────────────────────────────

async def main() -> None:
    init_db()
    sync_support_group()
    await bot.delete_webhook(drop_pending_updates=True)
    me = await bot.get_me()
    print(f"bot @{me.username} id={me.id}")
    if SUPPORT_GROUP_ID:
        try:
            await ensure_trial_topic()
            print(f"trial topic id = {TRIAL_TOPIC_ID}")
        except Exception as e:
            print(f"WARN: не создался топик заявок: {e}")
            print("Проверь: группа = форум, бот админ с Manage Topics, SUPPORT_GROUP_ID верный")
        try:
            await ensure_payments_topic()
            print(f"payments topic id = {PAYMENTS_TOPIC_ID}")
        except Exception as e:
            print(f"WARN: не создался топик оплат: {e}")
        if not heleket_configured():
            print("WARN: Heleket не настроен (HELEKET_MERCHANT / HELEKET_API_KEY) — оплата в меню недоступна")
        print(
            "Если ответы из топика не ловятся — в @BotFather → /setprivacy → Disable, "
            "потом выгони бота из группы и добавь снова."
        )
    else:
        print("Режим настройки: напиши /chatid в группе и пропиши SUPPORT_GROUP_ID в bot_config.py")
    print(
        f"support_bot started · group={SUPPORT_GROUP_ID or 'NOT SET'} · trial={TRIAL_DAYS}d · "
        f"admins={sorted(SUPPORT_ADMIN_IDS)} · heleket={'on' if heleket_configured() else 'off'}"
    )
    await dp.start_polling(bot, allowed_updates=["message", "callback_query"])



if __name__ == "__main__":
    asyncio.run(main())
