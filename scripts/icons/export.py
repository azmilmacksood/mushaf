"""Export shaped outlines for the icon generator.

The build must not depend on Python or HarfBuzz, so the shaping happens once
here and the resulting path data is committed as JSON. Regenerate only when the
wordmark itself changes.
"""
import json

from shape import shape

WORDS = {
    # Pausal vocalisation: damma, sukun, fatha, bare final fa'.
    "mushaf": "\u0645\u064f\u0635\u0652\u062d\u064e\u0641",
    # A whole word is illegible below ~48px, so the favicon uses a single
    # letter: the initial of mushaf. The isolated form is used rather than the
    # initial form, which at 32px collapses into a blob and stops reading as a
    # letter at all. Judged at the size a favicon is actually drawn.
    "mim": "\u0645",
    # Kept for reference: the previous mark, used to prove the pipeline matches.
    "alquran": "\u0627\u0644\u0652\u0642\u064f\u0631\u0652\u0622\u0646",
    "qaf": "\u0642",
}

if __name__ == "__main__":
    out = {}
    for name, text in WORDS.items():
        d, bbox, upem = shape(text)
        out[name] = {"text": text, "path": d, "bbox": list(bbox), "upem": upem}
        w = bbox[2] - bbox[0]
        h = bbox[3] - bbox[1]
        print(f"{name:9} bbox={bbox} aspect={w / h:.3f}")

    out["_provenance"] = {
        "font": "Scheherazade New Bold",
        "licence": "SIL Open Font Licence 1.1, see licenses/ScheherazadeNew-OFL.txt",
        "shaper": "HarfBuzz via uharfbuzz, RTL, script Arab, features kern+liga",
        "note": (
            "Outlines are flattened to SVG paths because SVG icons never load "
            "webfonts; a live <text> element falls back to a system serif."
        ),
    }
    with open("wordmarks.json", "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, indent=2)
    print("wrote wordmarks.json")
