"""Query-side expansion for the router: typo correction and synonyms."""
from __future__ import annotations

import re
from typing import Dict, List, Sequence, Tuple

from .lexicon import SYNONYMS, damerau_levenshtein, stem

# A5: a number followed by a NATIVE unit (px) — the request targets
# an absolute property in registry units, so the range check applies.
# Time units are excluded: the planner converts them ("2 seconds" ->
# 2000 ms), so the raw number says nothing about the range.
_UNIT_NUMBER_RE = re.compile(r"\b\d+(?:\.\d+)?\s*(?:px|pixels?)\b")

# Query-side-only synonyms (NOT in lexicon.SYNONYMS: tool_document expands
# SYNONYMS into the indexed corpus, and the embedder's corpus is
# fingerprint-pinned). Size adjectives whose noun lives in tool names:
# "wider osd hover area" must reach setOsdHoverWidth's "width" atom.
_QUERY_SYNONYMS: Dict[str, Tuple[str, ...]] = {
    "wider": ("width",),
    "narrower": ("width",),
    "widen": ("width",),
    # F3 (2026-09-28): "keep more notifications in history" asks for a
    # higher STORED-notification cap (notifs.maxNotifs, whose own noun
    # grammar says "stored notifications"); "keep" is the request's verb
    # for storage. Query-side only, additive, never re-indexed.
    "keep": ("stored",),

    # A5 (2026-09-30) sibling-disambiguation entries. Each cites the
    # upstream fact that justifies the equivalence. Query-side ONLY:
    # the lexicon.SYNONYMS home was tried first and cut — tool_document
    # expands that map into the indexed corpus, and the re-indexing
    # drifted BM25 enough to regress three previously-correct dev items
    # (0.9556 -> 0.9333). These never touch the index.
    # lock.enableFprint / lock.maxFprintTries: the C++ property spells
    # it "fprint" — "fingerprint" never lexically reaches the tool.
    "fingerprint": ("fprint",),
    "fingerprints": ("fprint",),
    # maxFprintTries: "N fingerprint attempts" IS the tries stepper.
    "attempts": ("tries",),
    "attempt": ("tries",),
    # notifications defaultExpireTimeout: a notification that "fades"
    # is one whose expire timeout elapsed.
    "fades": ("expire",),
    "fade": ("expire",),
    # desktopLyricsPosition enum value is "center"; the British
    # spelling never matched the enum word (paired with the A5
    # enum-value cue reading the expanded text).
    "centre": ("center",),
    # slideshowRandom: "shuffle" is the user's word for random order
    # (bar.slideshow.random, Nexus ToggleRow "random order").
    "shuffle": ("random",),
    # wallpaperRecolor(Strength): "tint" is the recolour family's own
    # word (background.wallpaperRecolor). ("colourize"/"colorize" ->
    # "recolour" was tried and CUT: setColorizeMediaGif is itself a
    # registry tool and the expansion degraded its confident route.)
    "tint": ("recolour",),
    "tinting": ("recolour",),
    # audioIncrement/brightnessIncrement: Nexus StepperRow "step" IS
    # the increment control. Measured on the grown dev set: WITH this
    # entry "make the volume step smaller" stays an honest AMBIGUOUS
    # ask; without it the same phrase confidently misroutes to
    # setMaxVolume (a confident-wrong). Restored on that evidence.
    "step": ("increment",),
    "steps": ("increment",),
}

# Query-side-only spelling variants (same reasoning: never touch the
# indexed corpus).
_SPELL_VARIANTS: Dict[str, Tuple[str, ...]] = {
    "visualizer": ("visualiser",),
    "visualiser": ("visualizer",),
}

# Digit -> word normalization for enum vocabulary (F4, D2): "24 hour"
# must reach setClockFormat's serialized enum words ("twenty four hour")
# instead of letting the bare number hijack unrelated numeric tools.
_DIGIT_WORDS = {
    0: "zero", 1: "one", 2: "two", 3: "three", 4: "four", 5: "five",
    6: "six", 7: "seven", 8: "eight", 9: "nine", 10: "ten",
    11: "eleven", 12: "twelve", 13: "thirteen", 14: "fourteen",
    15: "fifteen", 16: "sixteen", 17: "seventeen", 18: "eighteen",
    19: "nineteen", 20: "twenty", 30: "thirty", 40: "forty",
    50: "fifty", 60: "sixty", 70: "seventy", 80: "eighty", 90: "ninety",
}
_DIGIT_RE = re.compile(r"\b(\d{1,2})\s*h\b|\b(\d{1,2})\b")


def _digit_word_tokens(text: str) -> List[str]:
    """Additive word forms of small digits in the query ("24 hour" ->
    "twenty four", "12h" -> "twelve hour"). Only 0..99 with known word
    forms; larger numbers are left alone (they are real values, not
    vocabulary)."""
    out: List[str] = []
    for match in _DIGIT_RE.finditer(text):
        hour_form, plain = match.group(1), match.group(2)
        if hour_form is not None:
            value = int(hour_form)
            words = _DIGIT_WORDS.get(value)
            if words:
                out.extend(words.split())
                out.append("hour")
            continue
        if plain is None:
            continue
        value = int(plain)
        if value <= 20:
            out.append(_DIGIT_WORDS[value])
        elif value % 10 == 0 and value in _DIGIT_WORDS:
            out.append(_DIGIT_WORDS[value])
        elif value < 100:
            tens, ones = (value // 10) * 10, value % 10
            if tens in _DIGIT_WORDS and ones in _DIGIT_WORDS:
                out.extend((_DIGIT_WORDS[tens], _DIGIT_WORDS[ones]))
    return out



_WORD_SPLIT_RE = re.compile(r"[a-z]+")


def _typo_fix(text: str, vocab: Sequence[str], max_distance: int = 1) -> Tuple[str, List[str]]:
    """Bounded edit-distance query correction against indexed vocabulary."""
    vocab_set = set(vocab)
    words = _WORD_SPLIT_RE.findall(text.lower())
    fixed: List[str] = []
    evidence: List[str] = []
    for word in words:
        if word in vocab_set or stem(word) in vocab_set or len(word) <= 4:
            fixed.append(word)
            continue
        probes = [word]
        stemmed = stem(word)
        if stemmed != word and len(stemmed) >= 5:
            probes.append(stemmed)
        candidates: List[Tuple[int, str]] = []
        for cand in vocab:
            best_d = max_distance + 1
            for probe in probes:
                if abs(len(cand) - len(probe)) > max_distance:
                    continue
                d = damerau_levenshtein(probe, cand, cap=max_distance)
                if d < best_d:
                    best_d = d
            if best_d <= max_distance:
                candidates.append((best_d, cand))
        if len(candidates) == 1:
            best = candidates[0][1]
            evidence.append(f"typo: {word} -> {best} (edit distance {candidates[0][0]})")
            fixed.append(best)
        else:
            fixed.append(word)
    return " ".join(fixed), evidence


def _expand_query(text: str) -> Tuple[str, List[str]]:
    """Query-side expansion: typo fix, synonyms, spelling variants, digits."""
    from .vectorize import embedder
    vocab = embedder().vocab
    fixed, evidence = _typo_fix(text, vocab)
    words = _WORD_SPLIT_RE.findall(fixed)
    expanded: List[str] = list(words)
    for token in _digit_word_tokens(fixed):
        if token not in expanded:
            expanded.append(token)
            if token != "hour":
                evidence.append(f"digit: {token}")
    for word in words:
        for key in (word, stem(word)):
            for mapped in SYNONYMS.get(key, ()):
                if mapped not in expanded:
                    expanded.append(mapped)
                    evidence.append(f"synonym: {word} -> {mapped}")
        for mapped in _SPELL_VARIANTS.get(word, _SPELL_VARIANTS.get(stem(word), ())):
            if mapped not in expanded:
                expanded.append(mapped)
                evidence.append(f"spelling: {word} -> {mapped}")
        for mapped in _QUERY_SYNONYMS.get(word, _QUERY_SYNONYMS.get(stem(word), ())):
            if mapped not in expanded:
                expanded.append(mapped)
                evidence.append(f"synonym(query-side): {word} -> {mapped}")
    for a, b in zip(words, words[1:]):
        for joined in (f"{a}-{b}", f"{a}{b}"):
            for mapped in SYNONYMS.get(joined, ()):
                if mapped not in expanded:
                    expanded.append(mapped)
                    evidence.append(f"synonym: {a} {b} -> {mapped}")
    return " ".join(expanded), evidence
