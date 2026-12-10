import os
import re
import secrets
from flask import Flask, render_template, request, jsonify, session

from database import (
    init_db, get_player, click_player, claim_gift,
    get_profile, set_username, leaderboard,
    get_messages, send_message, claim_daily, claim_weekly, activate_power, claim_event_box
)

app = Flask(__name__)
app.secret_key = os.getenv("SECRET_KEY") or secrets.token_hex(32)
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.getenv("COOKIE_SECURE", "0") == "1",
    PERMANENT_SESSION_LIFETIME=60 * 60 * 24 * 30
)

init_db()

def current_user():
    user_id = session.get("user_id")
    if not user_id:
        return None
    return user_id

def require_user():
    user_id = current_user()
    if not user_id:
        return None, (jsonify(error="Session required"), 401)
    return user_id, None

@app.after_request
def no_cache(response):
    response.headers["Cache-Control"] = "no-store"
    return response

@app.route("/")
def home():
    if not session.get("user_id"):
        session["user_id"] = secrets.token_urlsafe(24)
        session.permanent = True
    get_player(session["user_id"])
    return render_template("index.html")

@app.route("/health")
def health():
    return jsonify(status="ok", project="ChristmasClicker")

@app.route("/api/state")
def state():
    user, error = require_user()
    if error:
        return error
    player = get_player(user)
    return jsonify(
        balance=player["balance"],
        clicks=player["clicks"],
        diamonds=player["diamonds"],
        boost_until=player["boost_until"]
    )

@app.route("/api/click", methods=["POST"])
def click():
    user, error = require_user()
    if error:
        return error
    success, player, multiplier = click_player(user)
    if not success:
        return jsonify(error="Too fast"), 429
    return jsonify(
        success=True, balance=player["balance"],
        clicks=player["clicks"], multiplier=multiplier,
        diamonds=player["diamonds"]
    )

@app.route("/api/gift", methods=["POST"])
def gift():
    user, error = require_user()
    if error:
        return error
    success, value, player = claim_gift(user)
    if not success:
        return jsonify(success=False, remaining=value), 429
    return jsonify(success=True, bonus=value, balance=player["balance"])

@app.route("/api/profile")
def profile():
    user, error = require_user()
    if error:
        return error
    return jsonify(get_profile(user))

@app.route("/api/profile/name", methods=["POST"])
def profile_name():
    user, error = require_user()
    if error:
        return error
    data = request.get_json(silent=True) or {}
    name = str(data.get("username", ""))
    if not set_username(user, name):
        return jsonify(error="Nickname 2-20 belgidan iborat bo‘lsin"), 400
    return jsonify(success=True, profile=get_profile(user))

@app.route("/api/leaderboard")
def top_players():
    return jsonify(players=leaderboard())

@app.route("/api/chat")
def chat():
    user, error = require_user()
    if error:
        return error
    try:
        after = max(0, int(request.args.get("after", 0)))
    except ValueError:
        after = 0
    return jsonify(messages=get_messages(after))

@app.route("/api/chat", methods=["POST"])
def chat_send():
    user, error = require_user()
    if error:
        return error
    data = request.get_json(silent=True) or {}
    message = str(data.get("message", ""))
    ok, result = send_message(user, message)
    if not ok:
        return jsonify(error=result), 429 if "kut" in result.lower() else 400
    return jsonify(success=True)

@app.route("/api/bonus/daily", methods=["POST"])
def daily():
    user, error = require_user()
    if error:
        return error
    success, bonus, player = claim_daily(user)
    if not success:
        return jsonify(error="Bugungi bonus allaqachon olingan"), 409
    return jsonify(success=True, bonus=bonus, balance=player["balance"])

@app.route("/api/bonus/weekly", methods=["POST"])
def weekly():
    user, error = require_user()
    if error:
        return error
    success, bonus, player = claim_weekly(user)
    if not success:
        return jsonify(error="Bu haftalik drop allaqachon olingan"), 409
    return jsonify(success=True, bonus=bonus, balance=player["balance"])



POWER_READY = {}

@app.route("/api/power", methods=["POST"])
def power():
    user, error = require_user()
    if error:
        return error

    now = __import__("time").time()
    uid = str(user)
    ready_at = POWER_READY.get(uid, 0)

    if now < ready_at:
        return jsonify(
            error="POWER qayta tayyor bo‘lishini kuting",
            retry_after=max(1, int(ready_at - now)),
            next_power_at=ready_at
        ), 429

    until = activate_power(user)
    next_power_at = now + 60
    POWER_READY[uid] = next_power_at

    return jsonify(
        success=True,
        boost_until=until,
        next_power_at=next_power_at
    )


@app.route("/api/event/state")
def event_state():
    user, error = require_user()
    if error:
        return error

    now = __import__("time").time()

    # 6 daqiqa kutish + 6 daqiqa faol event
    cycle = int(now // 720)
    elapsed = now - cycle * 720
    event_id = cycle + 1000000

    types = ["normal", "cosmic", "mega"]
    event_type = types[event_id % 3]
    next_event_type = types[(event_id + 1) % 3]

    event_active = elapsed >= 360
    event_start = cycle * 720 + 360

    if event_active:
        next_event_in = max(0, int(720 - elapsed))
    else:
        next_event_in = max(0, int(360 - elapsed))

    active_box = None
    if event_active:
        for index in range(5):
            spawn_at = event_start + 8 + index * 5
            if spawn_at <= now <= spawn_at + 2.5:
                active_box = index
                break

    return jsonify(
        event_id=event_id,
        event_type=event_type,
        next_event_type=next_event_type,
        is_mega=(event_type == "mega"),
        event_active=event_active,
        active_box=active_box,
        next_event_in=next_event_in,
        event_soon=(not event_active and next_event_in <= 30),
        elapsed=elapsed
    )

@app.route("/api/event/claim", methods=["POST"])
def event_claim():
    user, error = require_user()
    if error:
        return error
    data = request.get_json(silent=True) or {}
    try:
        event_id = int(data.get("event_id"))
        box_index = int(data.get("box_index"))
    except (TypeError, ValueError):
        return jsonify(error="Event ma’lumoti noto‘g‘ri"), 400

    success, message, reward = claim_event_box(user, event_id, box_index)
    if not success:
        return jsonify(error=message), 409
    return jsonify(success=True, reward=reward)

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.getenv("PORT", 5000)))
