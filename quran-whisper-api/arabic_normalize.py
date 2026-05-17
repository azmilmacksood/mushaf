"""
Arabic text normalization for Quran verse matching.
Strips diacritics and normalizes character variants so that
STT output (no tashkeel) can be compared against Uthmani text (fully voweled).
"""

import re
import unicodedata

# Unicode ranges for Arabic diacritics (tashkeel)
_TASHKEEL_RE = re.compile(
    r"[\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06FC]"
)

# Alef variants → plain Alef
_ALEF_RE = re.compile(r"[إأآٱ]")

# Hamza variants → plain Hamza
_HAMZA_RE = re.compile(r"[ؤئء]")


def remove_tashkeel(text: str) -> str:
    """Remove all Arabic diacritics (Fatha, Damma, Kasra, Shadda, Sukun, Tanween, etc.)."""
    text = text.replace("\u0671", "\u0627")  # Alef Wasla → regular Alef
    return _TASHKEEL_RE.sub("", text)


def normalize_arabic(text: str) -> str:
    """
    Fully normalize Arabic text for comparison.
    Strips diacritics, normalizes Alef/Hamza variants, removes tatweel.
    """
    t = remove_tashkeel(text)
    t = unicodedata.normalize("NFC", t)
    t = t.replace("\u0670", "").replace("\u0640", "")  # dagger alef, tatweel
    t = _ALEF_RE.sub("ا", t)
    t = _HAMZA_RE.sub("ء", t)
    t = t.replace("ى", "ي")  # Alif Maqsura → Ya
    t = t.replace("ة", "ه")  # Ta Marbuta → Ha
    t = re.sub(r"\s+", " ", t)
    return t.strip()
