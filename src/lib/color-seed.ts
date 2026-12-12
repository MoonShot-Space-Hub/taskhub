/**
 * Hashes any string id into one of 6 colours, deterministically, the same way
 * senderColorVar (chat-view.tsx) colours a group chat's own sender names — so the
 * same conversation, team, or other id always gets the same one of
 * --chat-sender-1..6 wherever it's shown, instead of everything sharing one flat
 * colour (owner: wants the app "more catchy, more colourful").
 */
const SEED_COLORS = 6;

export function seedColorIndex(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return (Math.abs(h) % SEED_COLORS) + 1;
}
