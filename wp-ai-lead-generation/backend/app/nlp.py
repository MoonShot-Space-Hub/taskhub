"""NLP lead scoring for WhatsApp chats (English, Hinglish and some Devanagari Hindi).

Every chat goes through three steps:

1. **Intent** - is this person a prospect (``sales``) or an existing customer
   asking for help (``support`` / ``refund``), or unhappy (``complaint``)?
2. **Signals** - phrases that show buying interest (asked fees, wants to join,
   asked how to pay, has capital ...) or the opposite (no money, not interested ...).
3. **Score** - signals add or subtract points from a base score, clamped to 0-100.
   ``hot >= 65``, ``warm >= 40``, otherwise ``cold``.

Every point comes with a human-readable reason and the message that triggered it,
so the sales team can see *why* a lead is hot. The ML model in ``model.py`` learns
on top of these signals once the team has labelled enough leads.
"""
from __future__ import annotations

import math
import re
from dataclasses import dataclass, field
from datetime import datetime, timezone

HOT_THRESHOLD = 65
WARM_THRESHOLD = 40
BASE_SCORE = 25
SUPPORT_SCORE_CAP = 35


def temperature_for(score: float | None) -> str | None:
    if score is None:
        return None
    if score >= HOT_THRESHOLD:
        return "hot"
    if score >= WARM_THRESHOLD:
        return "warm"
    return "cold"


def _rx(*patterns: str) -> re.Pattern[str]:
    return re.compile("|".join(f"(?:{p})" for p in patterns), re.IGNORECASE)


# --- Sales signals -----------------------------------------------------------
# (name, label shown to the team, points, pattern). Each signal counts once per chat.
SALES_SIGNALS: list[tuple[str, str, int, re.Pattern[str]]] = [
    # Trying to pay but it is not going through = ready to buy (unless the money was already taken)
    ("payment_trouble", "Trying to pay but the payment is failing", 22, _rx(
        r"\bpayment (?:nahi|nhi|nahin|not) (?:ho|hua|ho raha|going|happening|working|completed?)",
        r"\bpayment (?:fail|failed|failing|declined|stuck)", r"\bpayment fail hua\b",
        r"\b(?:unable|not able|could ?n'?t|cannot|can'?t) (?:to )?(?:pay|complete (?:the )?payment|make (?:the )?payment)",
        r"\bno payment link\b", r"\bpayment link (?:nahi|nhi|not)", r"\b(?:trying|tried)(?: multiple times)? to (?:pay|complete)",
        r"\bnot (?:been )?deducted\b", r"\b(?:nahi|nhi) kata\b", r"\bqr (?:code )?(?:not|nahi|nhi)\b")),
    ("payment_intent", "Asked how to pay", 20, _rx(
        r"\bhow (?:to|can i|do i) pay", r"\bpay(?:ment)? (?:kaise|kese|kaha|kahan|kar(?:na|u|oon)|krna)",
        r"\bpayment link", r"\b(?:gpay|google pay|phonepe|paytm|upi)\b(?!.*\b(?:done|kar diya|ho gaya|successful)\b)",
        r"\bemi (?:option|milega|available|hai kya)", r"\bpay karna\b", r"\bpay kr\w*\b")),
    ("join_intent", "Wants to join / enroll", 18, _rx(
        r"\b(?:want|would like|wish|ready) to (?:join|enroll|register|buy|purchase)",
        r"\bjoin (?:karna|krna|karni|krni|karunga|karungi|kar sakta|kar sakti|kaise|kese)",
        r"\b(?:enroll|enrol|admission|registration|register) (?:karna|krna|kaise|kese|link|lena|chahiye)",
        r"\bseat (?:book|reserve|chahiye)", r"\bsign ?up\b", r"\bi want (?:the )?(?:course|program|class)",
        r"\bcourse (?:lena|leni|kharid)", r"\bbuy (?:karna|krna|the course)", r"\bi(?:'m| am) interested\b",
        r"\binterested (?:hu|hoon|hain|in (?:the )?(?:course|program|class))", r"जॉइन")),
    ("price_inquiry", "Asked about fees", 12, _rx(
        r"\bfees?\b", r"\bfeez\b", r"\bprice\b", r"\bpricing\b", r"\bcost\b", r"\bcharges?\b",
        r"\bhow much\b", r"\bkitn[aei]\b", r"\bkethi\b", r"\bkitna paisa\b", r"\bdiscount\b", r"\boffer\b",
        r"\bemi\b", r"फीस", r"कितना", r"कितने")),
    ("callback_request", "Asked for a call", 12, _rx(
        r"\bcall (?:me|karo|kro|kijiye|kariye|back|book)", r"\bcallback\b", r"\barrange (?:a )?call",
        r"\bbaat (?:karni|krni|karna|krna|karwa)", r"\b(?:your|apka|aapka|unka) (?:contact )?number\b",
        r"\bcontact number\b", r"\bcall book\b", r"\bcounsel+or\b", r"\bdemo (?:class|session)")),
    ("schedule_inquiry", "Asked when the class/batch starts", 6, _rx(
        r"\b(?:next|upcoming|new) (?:batch|class|session|workshop|webinar)",
        r"\b(?:class|batch|course|session|workshop) (?:kab|kb|when|kitne baje|start)",
        r"\bkab (?:se|hai|start|shuru)", r"\bwhen (?:is|does|will) (?:the )?(?:class|batch|course|session|next)",
        r"\btiming", r"\bduration\b", r"\bschedule\b")),
    ("learning_desire", "Wants to learn trading / AI", 6, _rx(
        r"\bs[ie]+kh?n[aei]\b", r"\bs[ie]+k[h]?n[aei] (?:hai|h|ha|chahta|chahti)", r"\bsikhni\b", r"\bseekna\b",
        r"\bwant to learn\b", r"\bteach me\b", r"\blearn (?:trading|options|ai|stock)", r"\btraining (?:for|chahiye)",
        r"सीखना", r"सिखना")),
    ("trading_experience", "Already trades / has experience", 5, _rx(
        r"\b(?:already|currently) trad", r"\btrading kar(?:ta|ti|te) (?:hu|hoon|hai)", r"\bdemat\b",
        r"\boptions? trad", r"\bloss (?:ho|kar|itna)", r"\bstop ?loss\b", r"\bnifty\b", r"\bbank ?nifty\b")),
]

# --- Negative signals ---------------------------------------------------------
NEGATIVE_SIGNALS: list[tuple[str, str, int, re.Pattern[str]]] = [
    ("not_interested", "Said not interested / stop messaging", -30, _rx(
        r"\bnot interested\b", r"\bno interest\b", r"\binterest nahi", r"\bnahi chahiye\b", r"\bnhi chahiye\b",
        r"\bmat bhejo\b", r"\b(?:do not|don'?t|dont) (?:message|massage|msg|send)", r"\bstop (?:messag|sending|it)\b",
        r"^\s*stop\s*$", r"\bunsubscribe\b", r"\bband karo\b", r"\bblock\b")),
    ("no_money", "Says no money / cannot afford", -20, _rx(
        r"\bno money\b", r"\bpais[ae] nahi", r"\bpais[ae] nhi", r"\bitna paisa nahi", r"\bbalance nahi",
        r"\bkuch bhi balance", r"\bafford nahi\b", r"\bcan'?t afford\b", r"\bpaise nahi\b", r"पैसा नहीं",
        r"\bpas (?:to )?itna paisa nahi", r"\bcapital (?:nahi|nhi|nai|nahin|nehi)\b", r"\bno capital\b",
        r"\b(?:have|has) no (?:money|mo\w*|capital|fund)", r"\b(?:fund|funds|balance) (?:nahi|nhi|nai)\b",
        r"\bpaisa (?:nahi|nhi|nai) hai\b", r"\bpaise (?:nahi|nhi|nai) hai\b", r"\bno funds?\b")),
    ("price_objection", "Price objection / wants it free", -12, _rx(
        r"\bfree (?:me|mein|mai|m) (?:hoga|ho to|hai to)", r"\bonly free\b", r"\bmeh?n?ga\b", r"\bmehenga\b",
        r"\bexpensive\b", r"\bcostly\b", r"\bitna (?:nahi|nhi|nai)\b", r"\btoo much\b")),
    ("distrust", "Thinks it is fake / fraud", -15, _rx(
        r"\bfraud\b", r"\bfroud\b", r"\bfake\b", r"\bscam\b", r"\bcheat", r"\bdhokha\b", r"\bloot\b")),
    ("later", "Not now / later", -6, _rx(
        r"\bbaad (?:me|mein|mai)\b", r"\blater\b", r"\bnext month\b", r"\babhi nahi\b", r"\babhi nhi\b",
        r"\bbusy\b", r"\bkisi (?:aur|dusre|dosar) din\b")),
    ("minor", "Looks under 18 / school student", -10, _rx(
        r"\b1[0-7] ?(?:sal|saal|years?|yrs?)\b", r"\bschool\b", r"\bclass (?:[6-9]|1[0-2])(?:th)?\b")),
]

# --- Intent (existing customer vs prospect) ------------------------------------
SUPPORT_RX = _rx(
    r"\balready (?:registered|paid|enrolled|bought|purchased|joined)", r"\bmade (?:the )?payment",
    r"\bpayment (?:done|successful|successfully|kar diya|ho gaya|kiya|receipt|recipt)", r"\bmy payment\b",
    r"\bi (?:have )?paid\b", r"\bpaid (?:from|via|through|rs|₹)", r"\brecording", r"\blink (?:nahi|nhi|not) mil",
    r"\b(?:not|didn'?t|did not) (?:receive|recieve|get)d? (?:any )?(?:link|mail|email|info)",
    r"\bnot recieved\b", r"\bnot received\b", r"\blink (?:pls|please|plz|bhejo|send)", r"\bsend (?:me )?(?:the )?link",
    r"\bresend\b", r"\bwhere is the link", r"\blogin\b", r"\bdashboard\b", r"\bmembership group\b",
    r"\bcertificate\b", r"\binvoice\b", r"\bpdf (?:is )?not\b", r"\bbuy kiya tha\b", r"\bcourse buy kiya\b",
    r"\bspecial (?:ka )?link\b", r"\bspecial video\b", r"\bexisting student\b",
    r"\bi (?:have |had )?(?:purchased|bought|enrolled)\b", r"\bpurchased (?:your|the|a|this) (?:course|program|book)",
    r"\b(?:course|program|book) (?:liya|li|kharida|kharidi) (?:tha|thi|hai)\b", r"\bliya tha\b",
    r"\blink bhej (?:dijiye|do|dena)\b", r"\b(?:mobile|number) change\b", r"\bkab milega\b",
    r"\bsession (?:link|kab)\b", r"\bunable to (?:join|access|login|open)\b")
# Clear proof the person already paid / registered, or is pasting our own messages back to
# us. These are customers, never new leads - even if the same chat also asks about fees or dates.
CUSTOMER_RX = _rx(
    # Payment receipts and "I paid"
    r"\breceipt\b.*\bpay_\w+", r"\bpay_[A-Za-z0-9]{10,}", r"\(paid\)",
    r"\b(?:i|we|maine|humne|mene) (?:have |had |has |just |already )*(?:paid|pait|payed)\b",
    r"\bpaid (?:rs\.?|₹|inr|\d|the|for|on|via|from|through|amount)",
    r"\bpayment (?:done|successful|successfully|kar diya|kr diya|ho gaya|ho gya|kiya|kiya hai|receipt|recipt|confirmation)",
    # Already registered / bought / booked
    r"\bi (?:have |had |just |already )*(?:registered|enrolled|booked|bought|purchased|subscribed)\b",
    r"\b(?:registered|enrolled|booked) (?:for|in) (?:the |your |this |a )?(?:course|program|programme|session|webinar|workshop|event|abct|class|masterclass)",
    r"\b(?:booked|bought) (?:my |the |a )?(?:ticket|tickets|seat|slot)s?\b", r"\balready booked\b",
    r"\b(?:enroll|enrol|register|registration|book|purchase|payment) (?:kiya|kar diya|kr diya|ho gaya|ho gya|kiya tha|kiya hai)",
    r"\b(?:no|not|didn'?t|did not|nahi|nhi|haven'?t)\b[^.?!]{0,40}\bconf[io]rmation\b", r"\bconf[io]rmation (?:nahi|nhi|not)\b",
    # Our own messages forwarded back
    r"thank you for registering", r"\breminder that your scheduled session", r"\bdear participant\b",
    r"\bmembership area\b", r"\btap support number\b", r"\bwebinar (?:id|passcode)\b", r"greetings from malkansview",
    # After-sale needs
    r"\b(?:community|whatsapp group|telegram group|telegram) link\b", r"\bjoin (?:the )?(?:community|whatsapp group)\b",
    r"\bzoom link\b", r"\brecorded (?:session|video|class)", r"\bmiss(?:ed)? (?:the |this |today'?s |my )?(?:session|class|webinar)",
    r"\bcourse (?:nahi|nhi|not) (?:dikh|show|visible|open)", r"\bmy library\b", r"\blibrary (?:me|mein|mai)\b",
    r"\border (?:status|id|number)\b", r"\b(?:book|order) (?:delivery|deliver|dispatch|track)", r"\btracking\b",
    r"\bconfirmation of (?:book|order)", r"\b(?:update|change) (?:my )?(?:mobile|phone|whatsapp|email)",
    r"\bsolve nahi hua\b", r"\bbook received\b", r"\breceived (?:the |my )?book\b",
    # Found on the live AI review (19 Nov): customers the phrases above missed
    r"\bpaid (?:using|by|with|via)\b", r"\b(?:money|amount|payment|fees?) (?:already )?paid\b",
    r"\b(?:paid|payment) proof\b",
    r"\b(?:class|classes|course|program|book|seminar|workshop|webinar) (?:liya|liye|li|kharida|kharidi|join kiya) "
    r"(?:tha|the|thi|hai|h)\b",
    r"\b(?:box|kit|book|parcel|order|delivery) (?:abhi tak |ab tak |still )?(?:nahi|nhi|not) "
    r"(?:aaya|aya|ayi|aayi|mila|mili|received|arrived|delivered)",
    r"\bissue with (?:the |my |your )?(?:\w+ )?(?:offer|payment|order|course|class|login|access|book)\b",
    r"\bpais[ae] (?:bhi )?(?:chala|chla|chale) (?:gaya|gya|gaye)\b")
REFUND_RX = _rx(r"\brefund", r"\bmoney back\b", r"\bpaise wapas\b", r"\bpaisa wapas\b")

# WATI's menu buttons arrive as the button's text. They must not be read as the person's own words
# ("Courses & more questions - Fees, programs..." is not someone asking about fees).
# first line of the button -> "drop" (ignore), "customer" (after-sale menu) or "price" (asked for price).
MENU_BUTTONS = {
    "courses & more questions": "drop", "payment & refund": "drop", "#cashtags book": "drop",
    "main menu": "drop", "ho gaya, thanks": "drop",
    "zoom & recordings": "customer", "login & password": "customer", "order / delivery": "customer",
    "price & details": "price",
}


DEDUCTED_RX = _rx(r"\b(?:deducted|debited|deduction|kat gaya|kat gaye|kat gye|cut from)\b")
NEGATION_RX = _rx(r"\b(?:not|no|never|nahi|nhi|nahin|na)\b", r"n'?t\b")


def paid_by_deduction(text: str) -> bool:
    """"money was deducted from my bank" = paid (a customer); "payment was NOT deducted" = still trying to pay."""
    for m in DEDUCTED_RX.finditer(text or ""):
        before = text[max(0, m.start() - 18):m.start()]
        negated_after = re.match(r"\s*(?:nahi|nhi|nahin|na)\b", text[m.end():], re.IGNORECASE)   # "kata nahi"
        if not NEGATION_RX.search(before) and not negated_after:
            return True
    return False


def clean_messages(messages: list[str]) -> tuple[list[str], str | None]:
    """Remove WATI menu-button texts. Returns (the person's own messages, customer-menu evidence)."""
    kept, customer_menu = [], None
    for msg in messages:
        first = (msg or "").strip().splitlines()[0].strip().lower() if (msg or "").strip() else ""
        action = MENU_BUTTONS.get(first)
        if action is None:
            kept.append(msg)
        elif action == "customer" and customer_menu is None:
            customer_menu = f"Chose the menu option \"{msg.strip().splitlines()[0].strip()}\""
        elif action == "price":
            kept.append("price details")
    return kept, customer_menu
COMPLAINT_RX = _rx(r"\bfraud\b", r"\bfroud\b", r"\bscam\b", r"\bcheat", r"\bno one is responding\b",
                   r"\bnot picking\b", r"\bconsumer court\b", r"\bcomplain")

# --- Program detection (codes match public.programs.program_code) ---------------
PROGRAM_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("ABCT-AI", _rx(r"\babct\b", r"anybody can trade", r"trad(?:e|ing) with ai")),
    ("TIM", _rx(r"\btim\b", r"trader ?in ?me", r"traderinme")),
    ("OM", _rx(r"options? mastery", r"\boptions? (?:ke |ka )?course", r"mastery trading")),
    ("TOS", _rx(r"trader ?os\b")),
    ("AI-ELITE", _rx(r"ai elite")),
    ("AI-CREATOR", _rx(r"ai creator", r"\bai video", r"\bvideo pro?mpt", r"\bpro?mpt\b")),
    ("MUHURAT", _rx(r"\bm[ua]h[ua]?r[ua]?t", r"\bmuhurt", r"मुहूर्त")),
    ("MISSION-2026", _rx(r"mission ?2026")),
    ("MONEYFEST", _rx(r"moneyfest")),
    ("DLA", _rx(r"dream life accelerator", r"\bdla\b")),
    ("TFL", _rx(r"trader for life", r"\btfl\b")),
    ("MASTERS-LEGACY", _rx(r"master'?s legacy")),
    ("OPTION-SECRETS", _rx(r"option secrets?")),
    ("10X-COACHING", _rx(r"10x coaching")),
]

NUMBER_RX = re.compile(
    r"(?<![\d.,])(\d+(?:,\d+)*(?:\.\d+)?)\s*(lakh|lac|lakhs|l\b|k\b|thousand|hazar|hajar|लाख|हजार|cr|crore|rs|₹|rupees?)?",
    re.IGNORECASE)
MAX_PLAUSIBLE_CAPITAL = 50_000_000   # Rs 5 crore - anything bigger is a phone number / ID, not capital
CAPITAL_CONTEXT_RX = _rx(r"capital", r"budget", r"invest", r"\bpaisa\b", r"\bpaise\b", r"\bamount\b",
                          r"\bfund", r"\btak\b", r"\btaak\b", r"ताक", r"तक", r"lakh", r"लाख", r"\bk\b", r"rs|₹")
NO_CAPITAL_RX = _rx(r"^\s*(?:none|no|nil|nahi|nhi|0|zero)\s*$")


def parse_amount(text: str) -> float | None:
    """Largest rupee amount mentioned in a capital/budget-like phrase, e.g. "50k", "2 lakh", "2लाख"."""
    best: float | None = None
    for m in NUMBER_RX.finditer(text or ""):
        raw, unit = m.group(1).replace(",", ""), (m.group(2) or "").lower()
        if not unit and len(raw.split(".")[0]) >= 8:   # phone numbers, order IDs
            continue
        try:
            value = float(raw)
        except ValueError:
            continue
        if unit in ("lakh", "lac", "lakhs", "l", "लाख"):
            value *= 100_000
        elif unit in ("k", "thousand", "hazar", "hajar", "हजार"):
            value *= 1_000
        elif unit in ("cr", "crore"):
            value *= 10_000_000
        elif not unit:
            # A bare number only counts as money in a short answer like "50000" or "50"
            # (the AI agent asks "how much capital?" and people reply with a number).
            if len(text.strip()) > 12 or value < 1 or 1900 <= value <= 2100:
                continue
            if value < 1000:   # "50" in reply to a capital question almost always means 50k
                value *= 1_000
        if value > MAX_PLAUSIBLE_CAPITAL:
            continue
        best = value if best is None else max(best, value)
    return best


@dataclass
class ChatInput:
    """Everything the scorer knows about one lead."""
    messages: list[str] = field(default_factory=list)       # inbound text messages, oldest first
    inbound_count: int = 0                                    # all inbound messages incl. media
    last_message_at: datetime | None = None
    bot_temperature: str | None = None                        # what the WhatsApp AI agent decided
    bot_lead_status: str | None = None                        # e.g. "counsellor meeting booked"
    bot_capital: str | None = None                            # capital answer captured by the agent
    callback_requests: int = 0                                # rows in mkv_requests of type callback
    is_student: bool = False
    course_interest: str | None = None
    now: datetime | None = None


@dataclass
class ScoreResult:
    score: int | None
    temperature: str | None
    intent: str | None
    reasons: list[dict]
    detected_programs: list[str]
    features: dict[str, float]

    def as_dict(self) -> dict:
        return {"score": self.score, "temperature": self.temperature, "intent": self.intent,
                "reasons": self.reasons, "detected_programs": self.detected_programs}


FEATURE_NAMES = [s[0] for s in SALES_SIGNALS] + [s[0] for s in NEGATIVE_SIGNALS] + [
    "capital_points", "engagement_points", "recency_points", "bot_points", "callback_points",
    "program_mentions", "inbound_count_log", "days_since_last", "is_support", "is_refund", "is_complaint",
    "is_student", "text_length_log",
]


def _first_match(pattern: re.Pattern[str], messages: list[str]) -> str | None:
    for msg in messages:
        if pattern.search(msg):
            return msg.strip()[:160]
    return None


def detect_programs(text: str) -> list[str]:
    return [code for code, rx in PROGRAM_PATTERNS if rx.search(text)]


def classify_intent(messages: list[str], customer_menu: str | None = None) -> tuple[str, str | None]:
    """Return (intent, evidence). Sales signals win over a single support phrase only when stronger.
    Clear proof of an existing customer (paid, registered, receipt, our own message pasted back,
    after-sale menu) always means "support", even if the same chat also asks about fees."""
    if not messages and not customer_menu:
        return "other", None
    if ev := _first_match(REFUND_RX, messages):
        return "refund", ev
    if ev := _first_match(COMPLAINT_RX, messages):
        return "complaint", ev
    if ev := _first_match(CUSTOMER_RX, messages):
        return "support", ev
    if ev := next((m.strip()[:160] for m in messages if paid_by_deduction(m)), None):
        return "support", ev
    if customer_menu:
        return "support", customer_menu
    support_hits = sum(1 for m in messages if SUPPORT_RX.search(m))
    sales_hits = sum(1 for _, _, _, rx in SALES_SIGNALS[:5] if any(rx.search(m) for m in messages))
    if support_hits and support_hits >= sales_hits:
        return "support", _first_match(SUPPORT_RX, messages)
    if sales_hits or any(rx.search(m) for _, _, _, rx in SALES_SIGNALS for m in messages):
        return "sales", None
    return "other", None


def score_chat(chat: ChatInput) -> ScoreResult:
    messages, customer_menu = clean_messages([m for m in (chat.messages or []) if m and m.strip()])
    now = chat.now or datetime.now(timezone.utc)
    features: dict[str, float] = {name: 0.0 for name in FEATURE_NAMES}
    reasons: list[dict] = []
    full_text = "\n".join(messages)
    programs = detect_programs(full_text + "\n" + (chat.course_interest or ""))

    has_bot_info = bool(chat.bot_temperature or chat.bot_lead_status or chat.callback_requests)
    if not messages and not has_bot_info and not customer_menu:
        reason = {"signal": "no_chat", "label": "No WhatsApp conversation yet", "points": 0}
        return ScoreResult(None, None, None, [reason], programs, features)

    def add(signal: str, label: str, points: int, evidence: str | None = None) -> None:
        reasons.append({"signal": signal, "label": label, "points": points, **({"evidence": evidence} if evidence else {})})

    score = float(BASE_SCORE)

    for name, label, points, rx in SALES_SIGNALS + NEGATIVE_SIGNALS:
        ev = _first_match(rx, messages)
        if ev:
            features[name] = float(points)
            score += points
            add(name, label, points, ev)

    if programs:
        features["program_mentions"] = float(len(programs))
        score += 6
        add("program_mention", "Mentioned a program: " + ", ".join(programs), 6)

    # Capital / budget
    amount = None
    for msg in messages:
        if CAPITAL_CONTEXT_RX.search(msg) or len(msg.strip()) <= 12:
            a = parse_amount(msg)
            if a is not None:
                amount = a if amount is None else max(amount, a)
    bot_cap = (chat.bot_capital or "").strip()
    if bot_cap:
        if NO_CAPITAL_RX.search(bot_cap):
            amount = 0.0 if amount is None else amount
        else:
            a = parse_amount(bot_cap if len(bot_cap) <= 12 else bot_cap[:12])
            if a is not None:
                amount = a if amount is None else max(amount, a)
    if amount is not None and features["no_money"] == 0:
        if amount >= 100_000:
            cap = 15
        elif amount >= 25_000:
            cap = 8
        elif amount >= 10_000:
            cap = 2
        else:
            cap = -10
        features["capital_points"] = float(cap)
        score += cap
        add("capital", f"Capital mentioned: about Rs {amount:,.0f}", cap)

    # Engagement and recency
    n_in = max(chat.inbound_count, len(messages))
    eng = round(min(12.0, 4 * math.log2(1 + n_in))) if n_in else 0
    features["engagement_points"] = float(eng)
    features["inbound_count_log"] = math.log1p(n_in)
    if eng:
        score += eng
        add("engagement", f"{n_in} messages sent", eng)

    if chat.last_message_at:
        last = chat.last_message_at if chat.last_message_at.tzinfo else chat.last_message_at.replace(tzinfo=timezone.utc)
        days = max(0.0, (now - last).total_seconds() / 86400)
        features["days_since_last"] = days
        rec = 8 if days <= 2 else 4 if days <= 7 else -8 if days > 30 else 0
        if rec:
            features["recency_points"] = float(rec)
            score += rec
            add("recency", "Messaged in the last 2 days" if rec == 8 else
                "Messaged this week" if rec == 4 else "No message for 30+ days", rec)

    # What the WhatsApp AI agent already learned
    bot = 0
    status = (chat.bot_lead_status or "").lower()
    if "meeting booked" in status:
        bot += 20
        add("bot_meeting", "Booked a counsellor meeting with the AI agent", 20)
    elif "callback" in status:
        bot += 12
        add("bot_callback", "Requested a callback through the AI agent", 12)
    bt = (chat.bot_temperature or "").lower()
    if bt in ("hot", "warm", "cold"):
        pts = {"hot": 12, "warm": 6, "cold": -4}[bt]
        bot += pts
        add("bot_temperature", f"AI agent rated this lead {bt}", pts)
    features["bot_points"] = float(bot)
    score += bot
    if chat.callback_requests and "callback" not in status and "meeting" not in status:
        features["callback_points"] = 8.0
        score += 8
        add("callback_form", "Left callback details", 8)

    # Intent: existing customers asking for help are not sales leads
    intent, evidence = classify_intent(messages, customer_menu)
    features["is_support"] = float(intent == "support")
    features["is_refund"] = float(intent == "refund")
    features["is_complaint"] = float(intent == "complaint")
    features["is_student"] = float(chat.is_student)
    features["text_length_log"] = math.log1p(len(full_text))
    if intent in ("support", "refund", "complaint"):
        label = {"support": "Existing customer (already paid / registered, or asking for help) - not a new lead",
                 "refund": "Asking for a refund", "complaint": "Complaint / unhappy"}[intent]
        add(f"intent_{intent}", label, 0, evidence)
        score = min(score, SUPPORT_SCORE_CAP if intent == "support" else 15)
    else:
        # Lots of messages alone is not buying interest: warm/hot needs at least one real signal
        has_interest = (any(features[name] > 0 for name, *_ in SALES_SIGNALS)
                        or features["capital_points"] > 0 or features["bot_points"] > 0
                        or features["callback_points"] > 0)
        if not has_interest and score >= WARM_THRESHOLD:
            score = WARM_THRESHOLD - 1
            add("no_buying_signal", "No buying signal yet (only chatting) - capped at cold", 0)
    if chat.is_student:
        add("existing_student", "Already a student (upsell opportunity)", 0)

    final = int(round(max(0.0, min(100.0, score))))
    reasons.sort(key=lambda r: -abs(r["points"]))
    return ScoreResult(final, temperature_for(final), intent, reasons, programs, features)
