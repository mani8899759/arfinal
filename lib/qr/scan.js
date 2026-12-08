// Sticker payload: a normal web link, so ANY phone camera (or Google Lens) opens the
// walk-through straight at that spot. The in-app scanner reads the same link.
export const SITE = "https://site-ar-viewer.vercel.app";
export const qrText = (planId, spotId) => `${SITE}/walk?spot=${spotId}`;
export function parseQr(text) {
  if (!text) return null;
  try {
    const u = new URL(text);
    const spotId = u.searchParams.get("spot");
    if (u.pathname.startsWith("/walk") && spotId) return { planId: "rgf", spotId };
  } catch (e) { /* not a link */ }
  const [tag, planId, spotId] = text.split("|");
  return tag === "SARV2" && planId && spotId ? { planId, spotId } : null;
}
