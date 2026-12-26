"""Decides whether the user said yes. Plain code, so the AI can't answer for them.

If anything is unclear, the answer is no: the message goes back to the AI, which
can show the order again. Asking twice is better than ordering by mistake.
"""

# The message must start with one of these.
YES_WORDS = {
    "yes", "yeah", "yep", "yup", "ok", "okay", "sure", "confirm", "confirmed", "agree",
    "agreed", "ahead", "order", "place", "👍",
    "haan", "han", "avunu", "हाँ", "हां", "అవును",
}  # fmt: skip

# These may follow it. Any other word, such as "but" or "not", means it isn't a plain yes.
EXTRA_WORDS = {
    "please", "it", "this", "that", "the", "my", "now", "do", "go", "and", "i", "to",
    "everything", "ji", "kar", "karo", "karde", "kardo", "cheyyi", "pettu",
    "ऑर्डर", "कर", "करो", "दो", "జी", "ఆర్డర్", "చెయ్యి", "చేయి", "పెట్టు",
}  # fmt: skip


def is_yes(message: str) -> bool:
    if "?" in message:
        return False
    words = [word.strip(".,!।\"'") for word in message.lower().split()]
    words = [word for word in words if word]
    if words[:1] in (["please"], ["go"]):  # "please confirm", "go ahead"
        words = words[1:]
    if not words or words[0] not in YES_WORDS:
        return False
    return all(word in YES_WORDS | EXTRA_WORDS for word in words)
