// QCF v4 mushaf fonts are page-scoped: every font maps the SAME Private Use Area
// code points to different glyphs. The KFGQPC desktop fonts use the same family
// names we load over the web ("QCF4_Hafs_01", "QCF4_QBSML", …), so on a machine
// that has those desktop fonts installed — or that has a Windows font-substitution
// entry for one of those names — the system font can supply a glyph instead of ours
// and the verse/bismillah is drawn with the wrong (differently proportioned) glyph.
//
// Registering the web fonts under a namespaced family name that cannot exist on any
// system guarantees the bundled font is always the one that renders.
const FAMILY_PREFIX = 'AlQariQCF4';

export function qcf4Family(fontName: string): string {
  return `${FAMILY_PREFIX}-${fontName}`;
}

export function qcf4FontUrl(fontName: string): string {
  // The BSML (surah name) font has no _W suffix; the Hafs page fonts do.
  const fileName = fontName === 'QCF4_QBSML' ? `${fontName}.woff2` : `${fontName}_W.woff2`;
  return `/fonts/qcf4/${fileName}`;
}
