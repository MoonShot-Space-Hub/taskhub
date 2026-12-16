import dataclasses
from datetime import datetime, timedelta, timezone

import httpx
import pytest

from app import call_bot as bot
from app import repo, wati

NOW = datetime(2026, 11, 19, 6, 0, tzinfo=timezone.utc)          # 11:30 IST, Thursday


def run(*messages):
    """Drive the engine through a conversation; returns every turn."""
    turns, step, answers, retries = [bot.start()], "name", {}, 0
    for m in messages:
        t = bot.advance(step, answers, retries, m, NOW)
        turns.append(t)
        step, answers, retries = t.step, t.answers, t.retries
        if step in ("done", "cancelled", "abandoned"):
            break
    return turns


def test_new_course_booking_full_flow():
    turns = run("rahul sharma", "New course / program", "ABCT with AI", "Working professional", "IT engineer",
                "New to trading", "Tomorrow", "Evening (5-8)")
    assert turns[0].replies[0].text.startswith("Sure! 😊")
    assert turns[1].replies[0].text == "Thanks, Rahul! What is the call about?" and turns[1].replies[0].buttons == bot.TOPICS
    assert turns[2].replies[0].buttons == bot.PROGRAMS
    assert turns[3].replies[0].buttons == bot.OCCUPATIONS
    assert turns[4].replies[0].text == bot.ASK_WORK and turns[5].replies[0].buttons == bot.EXPERIENCE
    assert turns[6].replies[0].buttons == ["Tomorrow, 20 Nov", "Sat, 21 Nov", "Sun, 22 Nov"]   # never today
    assert turns[7].replies[0].buttons == bot.TIMES
    last = turns[-1]
    assert last.step == "done" and "booked for *Tomorrow, Evening (5-8)*" in last.replies[0].text
    b = last.booking
    assert b["name"] == "Rahul Sharma" and b["program"] == "ABCT with AI" and b["day"] == "Tomorrow (Fri 20 Nov)"
    assert b["call_date"] == "2026-11-20" and "_days" not in b
    assert (b["occupation"], b["work"], b["experience"]) == ("Working professional", "IT engineer", "New to trading")
    assert b["segment"] == "Working professional (IT engineer) · New to trading"
    assert bot.booking_summary(b) == (
        "Sales", "New course / program – ABCT with AI (booked on WhatsApp) | Working professional (IT engineer) · New to trading",
        "Tomorrow (Fri 20 Nov), Evening (5-8)")


def test_student_and_typed_occupation():
    b = run("Amit", "1", "2", "Student", "B.Com", "3", "2", "1")[-1].booking
    assert b["segment"] == "Student (B.Com) · 1 year or more" and b["day"] == "Sat 21 Nov" and b["call_date"] == "2026-11-21"
    turns = run("Amit", "1", "2", "retired", "skip", "1")
    assert turns[-1].step == "day" and turns[-1].answers["occupation"] == "Retired" and "work" not in turns[-1].answers
    turns = run("Amit", "1", "2", "what is the fee?")             # a question isn't an occupation
    assert turns[-1].step == "occupation" and turns[-1].replies[0].text.startswith(bot.PICK_A_BUTTON)


def test_today_is_never_offered_and_cannot_be_picked():
    late = datetime(2026, 11, 19, 19, 0, tzinfo=timezone.utc)      # 00:30 IST on Fri 20 Nov
    assert [label for label, _ in bot.day_options(late)][0] == "Tomorrow, 21 Nov"
    turns = run("Priya", "2")
    t = bot.advance("day", turns[-1].answers, 0, "Today", NOW)
    assert t.step == "day" and t.replies[0].buttons[0] == "Tomorrow, 20 Nov"
    t2 = bot.advance("day", t.answers, t.retries, "day after", NOW)
    assert t2.answers["call_date"] == "2026-11-21"


def test_support_topic_skips_program_and_numbers_work():
    turns = run("My name is Priya Patel", "2", "1", "3")      # numbers pick buttons
    b = turns[-1].booking
    assert b["name"] == "Priya Patel" and b["topic"] == "Help with my course" and "program" not in b
    assert "occupation" not in b and "segment" not in b         # profile questions are for new leads only
    assert b["day"].startswith("Tomorrow") and b["time"] == "Evening (5-8)"
    assert bot.booking_summary(b)[0] == "Support"


def test_wrong_answer_is_asked_once_then_bot_steps_back():
    turns = run("Rahul", "what are the fees?")
    assert turns[-1].step == "topic" and turns[-1].replies[0].text.startswith(bot.PICK_A_BUTTON)
    turns = run("Rahul", "what are the fees?", "I want to know about fees first")
    assert turns[-1].step == "abandoned" and turns[-1].replies == []     # left for the team


def test_stop_cancels_at_any_step():
    turns = run("Rahul", "STOP")
    assert turns[-1].step == "cancelled" and turns[-1].replies[0].text == bot.CANCELLED
    assert run("cancel")[-1].step == "cancelled"


def test_bad_names_are_rejected():
    assert bot._clean_name("9876543210") is None and bot._clean_name("ok") is not None
    assert bot._clean_name("x") is None and bot._clean_name("MERA NAAM AMIT KUMAR") == "Amit Kumar"


@pytest.mark.parametrize("text,hit", [("Please call me", True), ("can u call me", True), ("I want to book a call", True),
                                      ("counsellor se baat karni hai", True), ("Pl call me", True),
                                      ("fees kitni hai", False), ("I called yesterday", False), ("recall", False)])
def test_call_request_detection(text, hit):
    assert bool(bot.CALL_REQUEST_RX.search(text)) == hit


# --- sender ---------------------------------------------------------------------------------------
def test_sender_uses_v3_and_falls_back_to_host():
    calls = []

    def handler(req):
        calls.append((req.url.path, req.read()))
        return httpx.Response(404) if req.url.path.startswith("/374918/") else httpx.Response(200, json={"message": {}})

    s = bot.WatiSender("https://live-mt-server.wati.io/374918", "Bearer tok", transport=httpx.MockTransport(handler))
    s.send("919876543210", bot.Reply("Which day suits you?", ["Today", "Tomorrow", "Day after"]))
    s.send("919876543210", bot.Reply("hello"))
    paths = [p for p, _ in calls]
    assert paths == ["/374918/api/ext/v3/conversations/messages/interactive", "/api/ext/v3/conversations/messages/interactive",
                     "/api/ext/v3/conversations/messages/text"]            # remembered the working root
    assert b'"buttons": [{"text": "Today"}' in calls[1][1].replace(b'":[', b'": [').replace(b'},{', b'}, {') or b"Today" in calls[1][1]


def test_sender_falls_back_to_v1_for_the_classic_token():
    calls = []

    def handler(req):
        calls.append((req.url.path, dict(req.url.params), req.read()))
        if "/api/ext/v3/" in req.url.path:
            return httpx.Response(404) if req.url.path.startswith("/374918/") else httpx.Response(401, text="invalid_token")
        return httpx.Response(200, json={"result": True})

    s = bot.WatiSender("https://live-mt-server.wati.io/374918", "tok", transport=httpx.MockTransport(handler))
    s.send("919876543210", bot.Reply("May I know your name?"))
    s.send("919876543210", bot.Reply("Which day suits you?", ["Today", "Tomorrow", "Day after"]))
    paths = [p for p, _, _ in calls]
    assert paths[2:] == ["/374918/api/v1/sendSessionMessage/919876543210",
                         "/374918/api/v1/sendInteractiveButtonsMessage"]   # second message goes straight to v1
    assert calls[2][1] == {"messageText": "May I know your name?"}
    assert calls[3][1] == {"whatsappNumber": "919876543210"} and b"Today" in calls[3][2]


def test_sender_v1_result_false_is_an_error():
    def handler(req):
        if "/api/v1/" in req.url.path:
            return httpx.Response(200, json={"result": False, "info": "Ticket has been expired"})
        return httpx.Response(401)
    s = bot.WatiSender("https://x.wati.io/1", "t", transport=httpx.MockTransport(handler))
    with pytest.raises(bot.SendError, match="expired"):
        s.send("919876543210", bot.Reply("hi"))


def test_sender_explains_missing_send_permission():
    s = bot.WatiSender("https://x.wati.io/1", "t", transport=httpx.MockTransport(lambda r: httpx.Response(403, text="scope")))
    with pytest.raises(bot.SendError, match="conversationsv3:write"):
        s.send("919876543210", bot.Reply("hi"))


# --- glue: webhook message -> engine -> sender + database -------------------------------------------
class Fake:
    def __init__(self, monkeypatch, mode="on", human=False, recent=False):
        self.session, self.sent, self.calls, self.updates = None, [], [], []
        monkeypatch.setattr(bot, "settings", dataclasses.replace(bot.settings, call_bot_mode=mode,
                                                                 call_bot_test_numbers=["9876543210"]))
        monkeypatch.setattr(repo, "booking_active", lambda p: self.session)
        monkeypatch.setattr(repo, "booking_create", self.create)
        monkeypatch.setattr(repo, "booking_update", self.update)
        monkeypatch.setattr(repo, "human_replied_since", lambda p, since: human)
        monkeypatch.setattr(repo, "booking_recent", lambda p, since: recent or None)
        monkeypatch.setattr(repo, "booking_to_call", lambda *a: self.calls.append(a) or 77)
        self.sender = type("S", (), {"send": lambda _s, digits, reply: self.sent.append(reply)})()

    def create(self, p, d):
        self.session = {"id": 5, "step": "name", "answers": {}, "retries": 0, "updated_at": NOW}
        return self.session

    def update(self, sid, **f):
        self.updates.append(f)
        if f.get("status") != "active":
            self.session = None
        else:
            self.session = {**self.session, **{k: v for k, v in f.items() if k in ("step", "answers", "retries")},
                            "updated_at": NOW}

    def say(self, text, when=NOW):
        row = {"direction": "in", "phone10": "9876543210", "wa_digits": "919876543210", "content": text}
        return bot.handle_inbound(row, self.sender, when)


def test_whole_booking_through_the_webhook(monkeypatch):
    f = Fake(monkeypatch)
    assert f.say("hello")["bot"] == "idle" and f.sent == []              # no call request: bot stays quiet
    assert f.say("please call me")["bot"] == "active"
    for msg in ["Rahul Sharma", "New course / program", "Trading Plan 2027", "Business owner", "Shop owner",
                "Less than 1 year", "Day after"]:
        f.say(msg)
    res = f.say("Morning (10-1)")
    assert res == {"bot": "done", "step": "done", "sent": 1, "call_id": 77}
    phone, name, team, reason, when, booking, source, at = f.calls[0]
    assert (name, team, source) == ("Rahul Sharma", "Sales", "flow:5") and when == "Sat 21 Nov, Morning (10-1)"
    assert reason.endswith("Business owner (Shop owner) · Less than 1 year")
    assert f.updates[-1]["status"] == "done" and f.updates[-1]["call_id"] == 77
    assert len(f.sent) == 9                                              # 8 questions + confirmation


def test_bot_off_test_mode_and_safety_checks(monkeypatch):
    assert Fake(monkeypatch, mode="off").say("call me")["bot"] == "off"
    f = Fake(monkeypatch, mode="test")
    assert f.say("call me")["bot"] == "active"                          # our test number
    row = {"direction": "in", "phone10": "9000000000", "wa_digits": "919000000000", "content": "call me"}
    assert bot.handle_inbound(row, f.sender, NOW)["bot"] == "off"        # anyone else, in test mode
    assert Fake(monkeypatch, human=True).say("call me")["reason"] == "a team member is chatting with them"
    assert Fake(monkeypatch, recent=True).say("call me")["reason"] == "already booked in the last 24 hours"


def test_stale_booking_chat_expires(monkeypatch):
    f = Fake(monkeypatch)
    f.say("call me")
    res = f.say("Rahul", when=NOW + timedelta(hours=2))                   # replied 2 hours later
    assert f.updates[-1] == {"status": "expired"} and res["bot"] == "idle"


def test_bot_errors_never_break_the_webhook(monkeypatch):
    f = Fake(monkeypatch)
    f.sender = type("S", (), {"send": lambda *a: (_ for _ in ()).throw(bot.SendError("no permission"))})()
    assert f.say("call me") == {"bot": "error", "error": "SendError"}
    assert f.updates == [{"status": "abandoned"}] and f.session is None  # not left stuck as "active"


def test_send_failure_mid_chat_keeps_the_step(monkeypatch):
    f = Fake(monkeypatch)
    f.say("call me")
    good = f.sender
    f.sender = type("S", (), {"send": lambda *a: (_ for _ in ()).throw(bot.SendError("down"))})()
    assert f.say("Rahul Sharma")["bot"] == "error"
    assert f.session["step"] == "name" and len(f.updates) == 1          # nothing saved: same question next time
    f.sender = good
    assert f.say("Rahul Sharma")["step"] == "topic"


def test_webhook_runs_bot_only_for_new_messages(monkeypatch):
    from fastapi.testclient import TestClient

    from app import db, main
    monkeypatch.setattr(db, "is_configured", lambda: True)
    monkeypatch.setattr(main, "settings", dataclasses.replace(main.settings, wati_webhook_secret="s"))
    seen = []
    monkeypatch.setattr(bot, "handle_inbound", lambda row: seen.append(row["content"]) or {"bot": "active"})
    payload = {"eventType": "message", "id": "m1", "waId": "919876543210", "type": "text", "text": "call me"}
    monkeypatch.setattr(repo, "save_wati_message", lambda row, raw: True)
    assert TestClient(main.app).post("/api/webhooks/wati/s", json=payload).json()["bot"] == "active"
    monkeypatch.setattr(repo, "save_wati_message", lambda row, raw: False)       # WATI retry
    assert "bot" not in TestClient(main.app).post("/api/webhooks/wati/s", json=payload).json()
    assert seen == ["call me"]


def test_button_taps_are_saved_with_their_title():
    tap = {"eventType": "message", "id": "x", "waId": "919876543210", "type": "interactive", "text": None,
           "listReply": {"id": "3x4h9xf", "title": "Courses & more questions", "desription": "Fees, programs"},
           "buttonReply": None}
    assert wati.parse_event(tap)["content"] == "Courses & more questions"
    btn = dict(tap, listReply=None, buttonReply={"payload": "Tomorrow", "text": "Tomorrow"})
    assert wati.parse_event(btn)["content"] == "Tomorrow"


def test_already_booked_gets_a_reply_not_silence(monkeypatch):
    f = Fake(monkeypatch, recent={"day": "Tomorrow (Sat 21 Nov)", "time": "Afternoon (1-5)"})
    res = f.say("Book a call")
    assert res["reason"] == "already booked in the last 24 hours" and f.updates == [] and f.session is None
    assert f.sent[0].text.startswith("You already have a call request booked for *Tomorrow, Afternoon (1-5)* ✅")
    assert bot.already_booked_text({}).startswith("You already have a call request booked ✅")
