// Licensed badge art that must NOT live in this public repo (SAFEGUARDS 15).
// The pictures sit in the private "pet-art" store, folder badges/, and are shown through
// short-lived links to signed-in staff. If a file isn't uploaded (or the link fails),
// the badge simply uses the plain drawing that is in the repo, so nothing breaks.
import { supa } from './supabase.js';

const BUCKET = 'pet-art';
// badge key -> file in the store
const FILES = Object.fromEntries(['bcba', 'growth-seeker', 'shining-ray', 'helping-hand', 'aac-experience', 'bip-master', 'binder-training']
  .map((k) => [k, `badges/${k}.svg`]));
let urls = {};

// The private picture's link for a badge key, or null (then the repo drawing is used)
export const badgeArt = (key) => urls[key] || null;

export async function loadBadgeArt() {
  try {
    const paths = Object.values(FILES);
    const { data, error } = await supa.storage.from(BUCKET).createSignedUrls(paths, 3600);
    if (error) return;
    const byPath = Object.fromEntries((data || []).filter((x) => x.signedUrl).map((x) => [x.path, x.signedUrl]));
    urls = Object.fromEntries(Object.entries(FILES).filter(([, p]) => byPath[p]).map(([k, p]) => [k, byPath[p]]));
  } catch { /* not uploaded yet: keep the repo drawing */ }
}

export function clearBadgeArt() { urls = {}; }
