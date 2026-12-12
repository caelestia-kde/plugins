#!/usr/bin/env python3
"""Check that every i18n key exists in every supported language."""
import json
import re
import sys
from pathlib import Path

LANGS = [
    "en", "ru", "uk", "be", "de", "fr", "es", "it", "pt", "pt_BR", "nl", "pl",
    "cs", "sk", "hu", "ro", "bg", "el", "tr", "sv", "da", "nb", "fi", "et", "lv",
    "lt", "is", "he", "ar", "fa", "hi", "th", "vi", "id", "ms", "zh_CN", "zh_TW",
    "ja", "ko", "ca", "gl", "eu", "sr", "hr", "sl", "mk", "sq", "ka", "hy", "az",
    "kk", "uz",
]

path = Path(__file__).resolve().parent.parent / "i18n.js"
text = path.read_text(encoding="utf-8")
match = re.search(r"var STRINGS\s*=\s*", text)
if not match:
    sys.exit("i18n.js: STRINGS not found")
data, _ = json.JSONDecoder().raw_decode(text, match.end())

problems = []
for lang in LANGS:
    if lang not in data:
        problems.append(f"missing language: {lang}")
        continue
    if not data[lang]:
        problems.append(f"empty language: {lang}")

base = data.get("en", {})
for lang in LANGS:
    if lang not in data:
        continue
    for key, value in base.items():
        if key not in data[lang]:
            problems.append(f"{lang}: missing key {key}")
        elif not str(data[lang][key]).strip():
            problems.append(f"{lang}: empty key {key}")
    for key in data[lang]:
        if key not in base:
            problems.append(f"{lang}: unknown key {key}")
    for key, value in data[lang].items():
        for placeholder in re.findall(r"%\d+", value):
            if placeholder not in base.get(key, ""):
                problems.append(f"{lang}: {key} has unexpected placeholder {placeholder}")

extra = sorted(set(data) - set(LANGS))
for lang in extra:
    problems.append(f"unexpected language: {lang}")

if problems:
    print("\n".join(problems))
    sys.exit(1)

print(f"OK: {len(LANGS)} languages x {len(base)} keys, 0 missing")
