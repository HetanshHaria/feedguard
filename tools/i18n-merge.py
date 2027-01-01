"""Turns a translator's file of "number<TAB>text" lines into site/assets/i18n/<lang>.json, and checks it.
python3 tools/i18n-merge.py list            writes /tmp/fg-en.tsv, the numbered English list
python3 tools/i18n-merge.py gu file.tsv     merges; prints what is missing or broken"""
import json, os, re, sys
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../site/assets/i18n/"); en = list(json.load(open(D + "en.json")))
if sys.argv[1] == "list": open("/tmp/fg-en.tsv", "w").write("".join(f"{i}\t{k}\n" for i, k in enumerate(en))); sys.exit(print(len(en), "lines"))
lang, f = sys.argv[1:3]; got = {}
for l in open(f, encoding="utf8"):
    if "\t" in l: i, t = l.rstrip("\n").split("\t", 1); got[int(i)] = t.strip()
marks = lambda s: sorted(re.findall(r"\{[nx]\d*\}|</?\d+/?>", s)); bad = 0
for i, k in enumerate(en):
    w = "missing" if not got.get(i) else "placeholders or tags differ" if marks(k) != marks(got[i]) else "FeedGuard/CO₂/Wi-Fi/Bluetooth changed" if any(x in k and x not in got[i] for x in ("FeedGuard", "CO₂", "Wi-Fi", "Bluetooth")) else "same as English" if got[i] == k and re.search("[a-z]{3}", re.sub(r"FeedGuard( Dairy)?|Android|Windows|Mac|iPhone|KhetLabs|Wi-Fi|Bluetooth|Email|ppm", "", k)) else ""
    if w: bad += 1; print(i, w, "|", k[:70], "|", got.get(i, "")[:70])
if not any(i not in got for i in range(len(en))): json.dump({k: got[i] for i, k in enumerate(en)}, open(D + lang + ".json", "w"), ensure_ascii=False, indent=0); print(lang, "written,", bad, "to check")
