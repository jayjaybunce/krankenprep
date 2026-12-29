// Prep URLs are `/prep/:bossId` followed by any of these key/value
// segments, in this order: `section/:id`, `note/:id`, `raidplan/:shareId`,
// `tab/:tabId`. They're read as key/value pairs rather than by position so a
// URL can carry any subset of them (e.g. a note link without a raidplan, or
// a raidplan link without a note).
export type PrepRoute = {
  bossId?: string;
  sectionId?: number;
  noteId?: number;
  raidplanId?: string;
  tabId?: string;
};

const toNumber = (value: string): number | undefined => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : undefined;
};

export const parsePrepSplat = (splat: string): PrepRoute => {
  const [bossId, ...rest] = splat.split("/").filter(Boolean);
  const route: PrepRoute = { bossId: bossId || undefined };

  for (let i = 0; i + 1 < rest.length; i += 2) {
    const value = rest[i + 1];
    switch (rest[i]) {
      case "section":
        route.sectionId = toNumber(value);
        break;
      case "note":
        route.noteId = toNumber(value);
        break;
      case "raidplan":
        route.raidplanId = value;
        break;
      case "tab":
        route.tabId = value;
        break;
    }
  }

  return route;
};

export const prepPath = ({
  bossId,
  sectionId,
  noteId,
  raidplanId,
  tabId,
}: PrepRoute): string => {
  if (!bossId) return "/prep";
  let path = `/prep/${bossId}`;
  if (sectionId != null) path += `/section/${sectionId}`;
  if (noteId != null) path += `/note/${noteId}`;
  if (raidplanId) {
    path += `/raidplan/${raidplanId}`;
    if (tabId) path += `/tab/${tabId}`;
  }
  return path;
};
