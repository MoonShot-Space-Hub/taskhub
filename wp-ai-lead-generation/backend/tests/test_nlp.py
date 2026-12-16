from datetime import datetime, timedelta, timezone

import pytest

from app.nlp import ChatInput, classify_intent, detect_programs, parse_amount, score_chat

NOW = datetime(2026, 11, 16, 10, 0, tzinfo=timezone.utc)


def chat(*messages, days_ago=1, **kw):
    return ChatInput(messages=list(messages), inbound_count=len(messages),
                     last_message_at=NOW - timedelta(days=days_ago), now=NOW, **kw)


def test_strong_buyer_is_hot():
    r = score_chat(chat("Actually I want to join ABCT program. Please arrange this.", "How to pay with GPay?",
                        "abct ki fees kya hai", "Monday 11AM", bot_lead_status="counsellor meeting booked"))
    assert r.temperature == "hot", r.reasons
    assert r.intent == "sales"
    assert "ABCT-AI" in r.detected_programs
    signals = {x["signal"] for x in r.reasons}
    assert {"join_intent", "payment_intent", "price_inquiry", "bot_meeting"} <= signals


def test_fee_question_with_capital_is_warm_or_hot():
    r = score_chat(chat("hi", "tim ki fees kya hai", "abhi abct kab hai", "2 lakh tak invest kar sakta hu"))
    assert r.temperature in ("warm", "hot")
    assert any(x["signal"] == "capital" and x["points"] > 0 for x in r.reasons)


def test_no_money_is_cold():
    r = score_chat(chat("Hi", "How much per month", "Student", "No money"))
    assert r.temperature == "cold"
    assert any(x["signal"] == "no_money" for x in r.reasons)


def test_wants_free_is_cold():
    r = score_chat(chat("Sorry free mein hoga to bolo nahi to nahi karna hai thik hai na", "Ok"))
    assert r.temperature == "cold"


def test_existing_customer_support_is_not_a_hot_lead():
    r = score_chat(chat("Where is the link to join the session", "I have already registered and made payment also",
                        "Not recieved any link"))
    assert r.intent == "support"
    assert r.score <= 35
    assert r.temperature == "cold"


def test_refund_and_complaint_intents():
    assert classify_intent(["Hii I want a Refund"])[0] == "refund"
    assert classify_intent(["Next time do not massage me", "You all are froud"])[0] == "complaint"


def test_not_interested_overrides_engagement():
    r = score_chat(chat("course ki fees?", "ok", "not interested, do not message me"))
    assert r.temperature == "cold"


def test_minor_penalised():
    r = score_chat(chat("Hi mujhe trading sikhna hai", "Lakin me 16 Sal ka hu"))
    assert any(x["signal"] == "minor" for x in r.reasons)


def test_old_chat_loses_recency():
    fresh = score_chat(chat("tim ki fees kya hai", days_ago=1)).score
    stale = score_chat(chat("tim ki fees kya hai", days_ago=45)).score
    assert fresh > stale


def test_import_without_chat_is_unscored():
    r = score_chat(ChatInput(messages=[], now=NOW, course_interest="Trader In Me"))
    assert r.score is None and r.temperature is None
    assert r.detected_programs == ["TIM"]


def test_every_point_has_a_reason():
    r = score_chat(chat("I want to join", "fees kitni hai", "50k"))
    assert r.score == max(0, min(100, 25 + sum(x["points"] for x in r.reasons)))


# --- Regressions found on the real WhatsApp data (16 Nov 2026) ---------------------

def test_phone_number_is_not_capital():
    assert parse_amount("930520121") is None
    assert parse_amount("9876543210") is None
    r = score_chat(chat("course ka link bhej dijiye", "Purana number hi chalega", "930520121"))
    assert not any(x["signal"] == "capital" for x in r.reasons)


def test_no_capital_hinglish_is_no_money():
    r = score_chat(chat("Yes join hona chahta hu", "Abhi mere pass capital nhi hai mai treding sikhna chahta hu"))
    assert any(x["signal"] == "no_money" for x in r.reasons)
    r2 = score_chat(chat("I want to learn trading from basic", "I have no money"))
    assert any(x["signal"] == "no_money" for x in r2.reasons)


def test_bought_course_is_support():
    assert classify_intent(["I have purchased your course for ₹2,999 under the Diwali Offer.",
                            "I would like to know the schedule"])[0] == "support"
    assert classify_intent(["Mai kuchh time pahle sir ka ek course liya tha uska link bhej dijiye"])[0] == "support"


def test_chatty_without_buying_signal_stays_cold():
    r = score_chat(chat("Good morning sir", "Batao sir", "Abhi aya kya sir", "Abhi dikha kya sir", "ok", "hmm",
                        "sir", "ji", "haan", "theek hai", "ok sir", "acha"))
    assert r.temperature == "cold"
    assert any(x["signal"] == "no_buying_signal" for x in r.reasons)


def test_indian_comma_amounts():
    assert parse_amount("Rs 1,50,000") == 150_000
    assert parse_amount("budget 3,00,000 rs") == 300_000


@pytest.mark.parametrize("text,expected", [
    ("50k", 50_000), ("2 lakh", 200_000), ("2लाख ताक", 200_000), ("50", 50_000), ("2000rs", 2_000),
    ("Rs 1,50,000", 150_000), ("I am from 2026 batch and want more info", None),
])
def test_parse_amount(text, expected):
    assert parse_amount(text) == expected


def test_program_detection():
    assert detect_programs("Mujhe AI VIDEO SEEKNA HAI") == ["AI-CREATOR"]
    assert detect_programs("Mahurat special link") == ["MUHURAT"]
    assert "OM" in detect_programs("Options ke course ke baare mein jaankari")
    assert detect_programs("time pass") == []          # "tim" must be a whole word


# --- Customers are not leads (real WATI messages, 13-18 Nov 2026) ---------------
import pytest

from app.nlp import ChatInput as _Chat, clean_messages as _clean, score_chat as _score


def _s(*msgs):
    return _score(_Chat(messages=list(msgs), inbound_count=len(msgs)))


@pytest.mark.parametrize("msgs", [
    ("I cannot join watsapp community link", "Receipt pay_U1FwcZxRUMVUQ4 from Malkansview (Paid).pdf.pdf"),
    ("I have booked tickets for ABCT with AI session. Will I also get the session on the 21st?",),
    ("Hello", "I have registered for the ABCT with AI happening on 4th Dec but I haven't received any community link"),
    ("I just bought the ABCT with AI course for upcoming event of Dec 4th",),
    ("Hello sir, maine apka ABCT WITH AI course enroll kiya hai, but 21,22 ko meri office ki traning hai",),
    ("I attended the webinat on Nov 17th and paid 5950 but did not get the confirmation. The money was deducted from bank",),
    ("Dear sir / madam,\nWe have paid Rs 499 on behalf of #cashtag 2.0 Hindi edition on 10th november",),
    ("Dear Participant,\n\nThank you for registering for the *Trading Plan 2027 program.*",),
    ("Hi", "Hello,\n\nThis is a reminder that your scheduled session will begin today."),
    ("[image]", "I have already booked my ticket...", "ganeshcomp1@gmail.com"),
    ("Sir I was miss this session due to medical issue, but I was pait the 2999/-for mahurat spl 2.",),
    ("For book ,but no any message received about conformation of book purchases",),
    ("Hi", "Zoom & recordings\r\nZoom link, missed session"),
    ("Hi", "Login & password\r\nLogin, reset, course access", "Course nahi dikhta"),
])
def test_paid_or_registered_people_are_customers_not_leads(msgs):
    r = _s(*msgs)
    assert r.intent == "support" and r.temperature == "cold", (r.intent, r.score, r.reasons[:2])


@pytest.mark.parametrize("msgs", [
    ("Sar humne aapka Diwali special program dekha usmein Jo event ka hamen vah join karna hai uska payment link per "
     "payment nahin ho raha hai", "2999 vala"),
    ("We tried multiple times to complete payment of 2,999/= Rs on 14th Nov but unfortunately payment was not "
     "deducted from our account due to QR based error",),
    ("Hii", "There is no payment link after scanning the QR code for Trading Plan 2027. How to pay and book the seat?"),
    ("if 2999 offer avalbel i want to enroll",),
])
def test_people_trying_to_pay_stay_hot_or_warm_leads(msgs):
    r = _s(*msgs)
    assert r.intent == "sales" and r.temperature in ("hot", "warm"), (r.intent, r.score, r.reasons[:3])


def test_menu_buttons_are_not_read_as_the_persons_words():
    # "Fees" in the button text used to count as "asked about fees"
    r = _s("Hi", "Courses & more questions\r\nFees, programs, events, doubts", "ok")
    assert r.temperature == "cold" and all(x["signal"] != "price_inquiry" for x in r.reasons)
    # "refund" in the Payment & refund button is not a refund request
    assert _s("Payment & refund\r\nFailed payment, refund, GST", "Payment fail hua").intent == "sales"
    kept, menu = _clean(["Hi", "#CASHTAGS book\r\nPrice, bundle, delivery", "Price & details",
                         "Order / delivery"])
    assert kept == ["Hi", "price details"] and "Order / delivery" in menu


def test_real_prospect_questions_still_count():
    assert _s("Hi", "Courses & more questions\r\nFees, programs, events, doubts", "Rsi course fees kitna hai").temperature == "warm"
    assert _s("Please let me know the dates for ABCT program with AI",
              "How to pay for the above mentioned training program.").temperature in ("hot", "warm")


def test_deducted_vs_not_deducted():
    from app.nlp import paid_by_deduction
    assert paid_by_deduction("The money was deducted from bank")
    assert paid_by_deduction("paise kat gaye but no mail")
    assert not paid_by_deduction("payment was not deducted from our account")
    assert not paid_by_deduction("paisa kata nahi")


def test_receipt_document_and_caption_mark_customers():
    # These arrive as a document name / image caption, which scoring now reads too
    assert _s("I cannot join watsapp community link", "Please help me",
              "Receipt pay_U1FwcZxRUMVUQ4 from Malkansview (Paid).pdf.pdf").intent == "support"
    assert _s("Dear sir / madam,\nWe have paid Rs 499 on behalf of #cashtag 2.0 Hindi edition",
              "Book received Thanks").intent == "support"


@pytest.mark.parametrize("msgs", [
    # The 3 paying customers the live AI review found counted as hot leads (19 Nov)
    ("Hi your message said money is not paid. For your information attached here the money paid proof.",
     "Paid using Google Pay ✅"),
    ("Mera sawal ye h ki hamm 3k ka class liye the hamko samjh me nahi aa raha h", "Box abhi tak nahi aya hai",
     "Dono me h..... paisa bhi chala gaya"),
    ("Good day", "I had an issue with Diwali offer", "Can anyone help"),
])
def test_more_paying_customers_are_recognised(msgs):
    r = _s(*msgs)
    assert r.intent == "support", (r.intent, r.reasons[:2])


@pytest.mark.parametrize("msgs", [
    # ...without catching people who are still trying to buy
    ("I missed paying for mahurat trading offer", "Can I still enrol", "I'll pay it today"),
    ("Seat book for ABCT WITH AI by payment of Rs 2999",),
    ("Hi i interested in taking your course but unable to make the payment. Could u pls help me with this",),
    ("How can I pay for the abct without gst number",),
    ("abct ki fees kitni hai, kab start hoga",),
])
def test_buyers_are_not_caught_by_the_new_phrases(msgs):
    assert _s(*msgs).intent == "sales"
