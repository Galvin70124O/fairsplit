import { randomInt } from "node:crypto";

/** No 0/O, 1/I/L: codes are read aloud and typed on phones. 31 symbols, so 10 characters is about 50 bits. */
export const INVITE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** A random invite code like "K7QX-M2PA9R": 10 characters, shown with a hyphen after the 4th for readability. */
export function newInviteCode(length = 10) {
  let s = "";
  for (let i = 0; i < length; i++) s += INVITE_ALPHABET[randomInt(INVITE_ALPHABET.length)];
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}
