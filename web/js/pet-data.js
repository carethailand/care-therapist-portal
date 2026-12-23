// Team pet data (Portal 080). Everything the page changes goes through a
// database function; the page never sends a number of hearts it "has".
// The pet's pictures are licensed (Freepik) and live ONLY in the private
// "pet-art" store (SAFEGUARDS 15): the page asks for short-lived links and
// never keeps the files anywhere else.
import { supa } from './supabase.js';
import { XMAS_FILES } from './pet-scene.js';

const BUCKET = 'pet-art';
const must = ({ data, error }) => {
  if (error) throw new Error(error.message || String(error));
  return data;
};

export const petState = () => supa.rpc('pet_state').then(must);
export const chipIn = (trick, hearts = 1) => supa.rpc('pet_chip_in', { p_trick: trick, p_hearts: hearts }).then(must);
export const buyGift = (key, showName) => supa.rpc('pet_buy_gift', { p_key: key, p_show_name: !!showName }).then(must);
export const giveTreat = () => supa.rpc('pet_give_treat').then(must);
// Admin + Portal manager only (the database checks)
export const setName = (name) => supa.rpc('pet_set_name', { p_name: name, p_animal: null }).then(must);
export const giftShow = (key, shown) => supa.rpc('pet_gift_show', { p_key: key, p_shown: !!shown }).then(must);
// Q97: today's sky: 'auto' (follows the season, nothing falls), 'rain' or 'snow'. Back to auto the next day.
export const setSky = (sky) => supa.rpc('pet_set_sky', { p_sky: sky }).then(must);
export const bath = () => supa.rpc('pet_bath').then(must);
export const decorShow = (key, shown) => supa.rpc('pet_decor_show', { p_key: key, p_shown: !!shown }).then(must);
export const setPrice = (kind, key, price) => supa.rpc('pet_set_price', { p_kind: kind, p_key: key, p_price: price }).then(must);

// The files in the pet-art store (upload these in Supabase → Storage → pet-art).
export const GIFT_KEYS = ['room_books', 'room_frame', 'room_bluevase', 'room_smallvase', 'room_pilea', 'room_pillow', 'room_plant', 'room_rug'];
export const ART_FILES = [
  'cat/cat.json', 'cat/tricks.json',
  'scene/garden-hot.jpg', 'scene/garden-rainy.jpg', 'scene/garden-cool.jpg', 'scene/room.jpg',
  ...GIFT_KEYS.map((k) => `gifts/${k}.png`),
  ...XMAS_FILES,   // Q51: Christmas pictures (decor/…); fine if not uploaded yet
  'effects/smoke.json',   // Q56: little chimney clouds; fine if not uploaded yet (wavy smoke instead)
];

// Short-lived links (1 hour) for every art file, made once and reused until
// they are 50 minutes old. { 'scene/room.jpg': 'https://…', … }
let links = null;
let linksAt = 0;
export async function artLinks() {
  if (links && Date.now() - linksAt < 50 * 60000) return links;
  const { data, error } = await supa.storage.from(BUCKET).createSignedUrls(ART_FILES, 3600);
  if (error) throw new Error('The pet pictures could not be opened. ' + (error.message || ''));
  links = Object.fromEntries((data || []).filter((x) => x.signedUrl).map((x) => [x.path, x.signedUrl]));
  linksAt = Date.now();
  return links;
}

// The two drawings files (cat poses + trick poses), read once per visit.
const jsonCache = {};
export async function artJson(path) {
  if (jsonCache[path]) return jsonCache[path];
  const url = (await artLinks())[path];
  if (!url) throw new Error(`Pet art is missing: ${path}`);
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Pet art could not be read: ${path}`);
  jsonCache[path] = await r.json();
  return jsonCache[path];
}
