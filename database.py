import os
import re
import sqlite3
import time
from datetime import datetime, timezone

DB_PATH = os.getenv("DATABASE_PATH", "christmas.db")

def connect():
    db = sqlite3.connect(DB_PATH, timeout=20)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA busy_timeout=20000")
    return db

def init_db():
    with connect() as db:
        db.execute("PRAGMA journal_mode=WAL")
        db.execute("""
            CREATE TABLE IF NOT EXISTS players (
                user_id TEXT PRIMARY KEY,
                username TEXT NOT NULL DEFAULT 'Santa',
                balance INTEGER NOT NULL DEFAULT 0,
                clicks INTEGER NOT NULL DEFAULT 0,
                last_click REAL NOT NULL DEFAULT 0,
                last_gift REAL NOT NULL DEFAULT 0,
                created_at REAL NOT NULL DEFAULT 0
            )
        """)

        columns = {r["name"] for r in db.execute(
            "PRAGMA table_info(players)"
        )}
        if "username" not in columns:
            db.execute("ALTER TABLE players ADD COLUMN username TEXT NOT NULL DEFAULT 'Santa'")
        if "created_at" not in columns:
            db.execute("ALTER TABLE players ADD COLUMN created_at REAL NOT NULL DEFAULT 0")
        if "diamonds" not in columns:
            db.execute("ALTER TABLE players ADD COLUMN diamonds INTEGER NOT NULL DEFAULT 0")
        if "boost_until" not in columns:
            db.execute("ALTER TABLE players ADD COLUMN boost_until REAL NOT NULL DEFAULT 0")

        db.execute("""
            CREATE TABLE IF NOT EXISTS event_claims (
                user_id TEXT NOT NULL,
                event_id INTEGER NOT NULL,
                box_index INTEGER NOT NULL,
                reward_type TEXT NOT NULL,
                reward_value INTEGER NOT NULL,
                claimed_at REAL NOT NULL,
                PRIMARY KEY(user_id, event_id, box_index)
            )
        """)

        db.execute("""
            CREATE TABLE IF NOT EXISTS chat_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL,
                username TEXT NOT NULL,
                message TEXT NOT NULL,
                created_at REAL NOT NULL
            )
        """)

        db.execute("""
            CREATE TABLE IF NOT EXISTS bonus_claims (
                user_id TEXT NOT NULL,
                claim_date TEXT NOT NULL,
                PRIMARY KEY(user_id, claim_date)
            )
        """)

        db.execute("""
            CREATE TABLE IF NOT EXISTS weekly_claims (
                user_id TEXT NOT NULL,
                week_key TEXT NOT NULL,
                PRIMARY KEY(user_id, week_key)
            )
        """)

        db.execute("""
            CREATE INDEX IF NOT EXISTS idx_chat_id
            ON chat_messages(id)
        """)

def ensure_player(user_id):
    now = time.time()
    with connect() as db:
        db.execute("""
            INSERT OR IGNORE INTO players
            (user_id, username, created_at)
            VALUES (?, ?, ?)
        """, (user_id, "Santa-" + user_id[-4:], now))

def get_player(user_id):
    ensure_player(user_id)
    with connect() as db:
        return dict(db.execute(
            "SELECT * FROM players WHERE user_id=?",
            (user_id,)
        ).fetchone())

def set_username(user_id, username):
    username = re.sub(r"\s+", " ", username).strip()
    if not 2 <= len(username) <= 20:
        return False
    if any(ord(c) < 32 for c in username):
        return False

    ensure_player(user_id)
    with connect() as db:
        db.execute(
            "UPDATE players SET username=? WHERE user_id=?",
            (username, user_id)
        )
    return True

def click_player(user_id):
    now = time.time()
    ensure_player(user_id)

    with connect() as db:
        player = db.execute(
            "SELECT * FROM players WHERE user_id=?",
            (user_id,)
        ).fetchone()

        if now - player["last_click"] < 0.08:
            return False, dict(player), 1

        multiplier = 2 if now < player["boost_until"] else 1
        db.execute("""
            UPDATE players
            SET balance=balance+?,
                clicks=clicks+1,
                last_click=?
            WHERE user_id=?
        """, (multiplier, now, user_id))

        updated = db.execute(
            "SELECT * FROM players WHERE user_id=?",
            (user_id,)
        ).fetchone()
        return True, dict(updated), multiplier

def activate_power(user_id):
    now = time.time()
    ensure_player(user_id)
    until = now + 1.5
    with connect() as db:
        db.execute(
            "UPDATE players SET boost_until=? WHERE user_id=?",
            (until, user_id)
        )
    return until

def claim_event_box(user_id, event_id, box_index):
    now = time.time()
    ensure_player(user_id)

    if box_index not in range(5):
        return False, "Noto‘g‘ri sovg‘a qutisi", None

    # Yangi event ID lar eski claim yozuvlari bilan to‘qnashmaydi
    if event_id < 1000000:
        return False, "Event ma’lumoti noto‘g‘ri", None

    cycle = event_id - 1000000
    current_cycle = int(now // 720)

    if cycle != current_cycle:
        return False, "Bu event muddati tugagan", None

    event_start = cycle * 720 + 360
    if now < event_start or now >= event_start + 360:
        return False, "Event hozir faol emas", None

    spawn_at = event_start + 8 + box_index * 5
    if now < spawn_at or now > spawn_at + 2.5:
        return False, "Quti vaqti tugadi", None

    mega = (event_id % 3 == 2)
    jackpot_index = event_id % 5
    jackpot = box_index == jackpot_index

    if jackpot and mega:
        reward_type, reward_value = (
            ("stars", 20000) if event_id % 4 == 0 else ("diamonds", 10000)
        )
    elif jackpot:
        reward_type, reward_value = (
            ("stars", 2000) if event_id % 4 == 1 else ("diamonds", 500)
        )
    else:
        rewards = [
            ("stars", 100 + (event_id % 4) * 25),
            ("diamonds", 10 + (event_id % 3) * 5),
            ("stars", 250 + (event_id % 5) * 50),
            ("diamonds", 25 + (event_id % 4) * 5),
            ("stars", 150 + (event_id % 6) * 30)
        ]
        reward_type, reward_value = rewards[(box_index + event_id) % 5]

    with connect() as db:
        try:
            db.execute("""
                INSERT INTO event_claims
                (user_id, event_id, box_index, reward_type, reward_value, claimed_at)
                VALUES (?, ?, ?, ?, ?, ?)
            """, (user_id, event_id, box_index, reward_type, reward_value, now))
        except sqlite3.IntegrityError:
            return False, "Bu quti allaqachon ochilgan", None

        column = "balance" if reward_type == "stars" else "diamonds"
        db.execute(
            f"UPDATE players SET {column}={column}+? WHERE user_id=?",
            (reward_value, user_id)
        )
        player = dict(db.execute(
            "SELECT * FROM players WHERE user_id=?", (user_id,)
        ).fetchone())

    return True, "OK", {
        "type": reward_type,
        "value": reward_value,
        "mega": jackpot and mega,
        "balance": player["balance"],
        "diamonds": player["diamonds"]
    }

def claim_gift(user_id):
    now = time.time()
    ensure_player(user_id)

    with connect() as db:
        player = db.execute(
            "SELECT * FROM players WHERE user_id=?",
            (user_id,)
        ).fetchone()

        remaining = max(0, 60 - int(now - player["last_gift"]))
        if remaining > 0:
            return False, remaining, dict(player)

        db.execute("""
            UPDATE players
            SET balance=balance+10, last_gift=?
            WHERE user_id=?
        """, (now, user_id))

        updated = db.execute(
            "SELECT * FROM players WHERE user_id=?",
            (user_id,)
        ).fetchone()
        return True, 10, dict(updated)

def claim_daily(user_id):
    ensure_player(user_id)
    day = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    with connect() as db:
        try:
            db.execute(
                "INSERT INTO bonus_claims VALUES (?, ?)",
                (user_id, day)
            )
        except sqlite3.IntegrityError:
            return False, 0, get_player(user_id)

        db.execute(
            "UPDATE players SET balance=balance+20 WHERE user_id=?",
            (user_id,)
        )
        return True, 20, dict(db.execute(
            "SELECT * FROM players WHERE user_id=?",
            (user_id,)
        ).fetchone())

def claim_weekly(user_id):
    ensure_player(user_id)
    now = datetime.now(timezone.utc)
    week = now.strftime("%G-W%V")

    with connect() as db:
        try:
            db.execute(
                "INSERT INTO weekly_claims VALUES (?, ?)",
                (user_id, week)
            )
        except sqlite3.IntegrityError:
            return False, 0, get_player(user_id)

        db.execute(
            "UPDATE players SET balance=balance+100 WHERE user_id=?",
            (user_id,)
        )
        return True, 100, dict(db.execute(
            "SELECT * FROM players WHERE user_id=?",
            (user_id,)
        ).fetchone())

def get_profile(user_id):
    player = get_player(user_id)
    with connect() as db:
        rank = db.execute(
            "SELECT COUNT(*)+1 FROM players WHERE balance>?",
            (player["balance"],)
        ).fetchone()[0]
        total = db.execute(
            "SELECT COUNT(*) FROM players"
        ).fetchone()[0]

    return {
        "username": player["username"],
        "balance": player["balance"],
        "clicks": player["clicks"],
        "rank": rank,
        "players": total
    }

def leaderboard():
    with connect() as db:
        rows = db.execute("""
            SELECT username, balance, clicks
            FROM players
            ORDER BY balance DESC, clicks DESC
            LIMIT 10
        """).fetchall()
        return [dict(row) for row in rows]

def get_messages(after=0):
    with connect() as db:
        rows = db.execute("""
            SELECT id, username, message, created_at
            FROM chat_messages
            WHERE id>?
            ORDER BY id DESC
            LIMIT 50
        """, (after,)).fetchall()
        return [dict(row) for row in reversed(rows)]

def send_message(user_id, message):
    message = re.sub(r"\s+", " ", message).strip()
    if not message or len(message) > 200:
        return False, "Xabar 1-200 belgi bo‘lishi kerak"

    ensure_player(user_id)
    now = time.time()

    with connect() as db:
        player = db.execute(
            "SELECT username FROM players WHERE user_id=?",
            (user_id,)
        ).fetchone()

        last = db.execute("""
            SELECT created_at FROM chat_messages
            WHERE user_id=?
            ORDER BY id DESC LIMIT 1
        """, (user_id,)).fetchone()

        if last and now - last["created_at"] < 2:
            return False, "Juda tez yozayapsiz. Biroz kuting."

        db.execute("""
            INSERT INTO chat_messages
            (user_id, username, message, created_at)
            VALUES (?, ?, ?, ?)
        """, (user_id, player["username"], message, now))

        db.execute("""
            DELETE FROM chat_messages
            WHERE id NOT IN (
                SELECT id FROM chat_messages
                ORDER BY id DESC LIMIT 300
            )
        """)

    return True, "OK"
