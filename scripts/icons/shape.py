"""Shape an Arabic word with HarfBuzz and flatten it to a single SVG path.

SVG icons never load webfonts, so the mark cannot rely on live <text>. The
outlines are baked into path data at build time instead.
"""
import sys
import uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.misc.transform import Transform

FONT = "ScheherazadeNew-Bold.ttf"


def shape(text, font_path=FONT):
    with open(font_path, "rb") as fh:
        data = fh.read()
    face = hb.Face(data)
    hbfont = hb.Font(face)
    upem = face.upem
    hbfont.scale = (upem, upem)
    hb.ot_font_set_funcs(hbfont)

    buf = hb.Buffer()
    buf.add_str(text)
    buf.direction = "rtl"
    buf.script = "Arab"
    buf.language = "ar"
    hb.shape(hbfont, buf, {"kern": True, "liga": True})

    tt = TTFont(font_path)
    glyphset = tt.getGlyphSet()
    order = tt.getGlyphOrder()

    pen = SVGPathPen(glyphset, ntos=lambda v: f"{v:.1f}")
    bounds = BoundsPen(glyphset)

    x = y = 0
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        name = order[info.codepoint]
        t = Transform().translate(x + pos.x_offset, y + pos.y_offset)
        glyphset[name].draw(TransformPen(pen, t))
        glyphset[name].draw(TransformPen(bounds, t))
        x += pos.x_advance
        y += pos.y_advance

    return pen.getCommands(), bounds.bounds, upem


if __name__ == "__main__":
    d, bbox, upem = shape(sys.argv[1] if len(sys.argv) > 1 else "الْقُرْآن")
    print("upem", upem)
    print("bbox", bbox)
    print("len", len(d))
    print(d[:220])
