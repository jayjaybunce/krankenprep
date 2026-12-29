// Which Wowhead site spell links and their tooltips read from. The new
// tier's spells are only on Wowhead's "PTR 2" site (wowhead.com/ptr-2/...),
// which also has every current spell, so all spell links (notes and the
// spell search) use it for now.
// Set this back to "" (live) once the tier ships, or tooltips may break
// when Wowhead moves PTR 2 on to the next patch.
const SPELL_WOWHEAD_SITE = "ptr-2";

export const spellWowheadUrl = (spellId: string | number) =>
  `https://www.wowhead.com/${SPELL_WOWHEAD_SITE ? `${SPELL_WOWHEAD_SITE}/` : ""}spell=${spellId}`;
// Tells Wowhead's tooltip script which site to fetch the tooltip from; a
// plain href to a PTR page isn't enough on its own.
export const spellWowheadData = (spellId: string | number) =>
  `spell=${spellId}${SPELL_WOWHEAD_SITE ? `&domain=${SPELL_WOWHEAD_SITE}` : ""}`;
