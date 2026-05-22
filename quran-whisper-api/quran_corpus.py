"""
Quran corpus loader and verse matcher.
Downloads and caches the Quran text from api.quran.com, then provides
fuzzy matching of transcribed text against the corpus.
"""

import json
import os
from dataclasses import dataclass

import requests
from rapidfuzz import fuzz

from arabic_normalize import normalize_arabic

QURAN_API = "https://api.quran.com/api/v4"
CORPUS_PATH = os.environ.get("QURAN_JSON_PATH", "quran_corpus.json")


@dataclass
class Verse:
    verse_key: str  # e.g. "2:255"
    chapter: int
    verse: int
    text_uthmani: str
    text_normalized: str


@dataclass
class VerseMatch:
    verse_key: str
    chapter: int
    verse: int
    text_uthmani: str
    confidence: float  # 0-100


class QuranCorpus:
    """In-memory Quran text corpus with fuzzy verse matching."""

    def __init__(self) -> None:
        self.verses: list[Verse] = []
        self._by_chapter: dict[int, list[Verse]] = {}

    def load(self) -> None:
        """Load or download the Quran corpus."""
        if os.path.exists(CORPUS_PATH):
            with open(CORPUS_PATH, encoding="utf-8") as f:
                data = json.load(f)
        else:
            data = self._download_corpus()
            with open(CORPUS_PATH, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=2)

        self.verses = []
        self._by_chapter = {}
        for item in data:
            v = Verse(
                verse_key=item["verse_key"],
                chapter=item["chapter"],
                verse=item["verse"],
                text_uthmani=item["text_uthmani"],
                text_normalized=normalize_arabic(item["text_uthmani"]),
            )
            self.verses.append(v)
            self._by_chapter.setdefault(v.chapter, []).append(v)

    def _download_corpus(self) -> list[dict]:
        """Download all 6236 verses from api.quran.com."""
        print("Downloading Quran corpus from api.quran.com...")
        all_verses: list[dict] = []
        for chapter in range(1, 115):
            url = f"{QURAN_API}/verses/by_chapter/{chapter}?fields=text_uthmani&per_page=300"
            resp = requests.get(url, timeout=30)
            resp.raise_for_status()
            for v in resp.json()["verses"]:
                all_verses.append({
                    "verse_key": v["verse_key"],
                    "chapter": chapter,
                    "verse": v["verse_number"],
                    "text_uthmani": v["text_uthmani"],
                })
        print(f"Downloaded {len(all_verses)} verses")
        return all_verses

    def match(
        self,
        transcript: str,
        chapter: int | None = None,
        page_verse_keys: list[str] | None = None,
        top_k: int = 5,
    ) -> list[VerseMatch]:
        """
        Match a transcript against Quran verses using fuzzy string matching.

        Args:
            transcript: Arabic text from STT (typically no diacritics)
            chapter: Optional chapter number to narrow search
            page_verse_keys: Optional list of verse keys to search within
            top_k: Number of top matches to return
        """
        normalized = normalize_arabic(transcript)
        if not normalized:
            return []

        # Determine search space
        if page_verse_keys:
            key_set = set(page_verse_keys)
            candidates = [v for v in self.verses if v.verse_key in key_set]
        elif chapter:
            candidates = self._by_chapter.get(chapter, [])
        else:
            candidates = self.verses

        if not candidates:
            return []

        # Score each candidate
        scored: list[tuple[Verse, float]] = []
        for v in candidates:
            # Use token_set_ratio for robustness against word order / partial matches
            score = fuzz.token_set_ratio(normalized, v.text_normalized)

            # Also check partial ratio for mid-verse matching
            partial = fuzz.partial_ratio(normalized, v.text_normalized)
            best = max(score, partial)

            scored.append((v, best))

        # Sort by score descending
        scored.sort(key=lambda x: x[1], reverse=True)

        return [
            VerseMatch(
                verse_key=v.verse_key,
                chapter=v.chapter,
                verse=v.verse,
                text_uthmani=v.text_uthmani,
                confidence=score,
            )
            for v, score in scored[:top_k]
            if score > 40  # minimum threshold
        ]
