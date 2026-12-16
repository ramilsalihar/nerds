// Pitch decks are PDFs on Cloudinary (image type), so Cloudinary can render
// any page as an image. Used for the cover thumbnail next to "Open deck".
export const MAX_DECK_BYTES = 10 * 1024 * 1024

export function deckCoverUrl(deckUrl: string, width = 480): string | null {
  if (!deckUrl.includes('/image/upload/') || !/\.pdf$/i.test(deckUrl)) return null
  return deckUrl.replace('/image/upload/', `/image/upload/pg_1,w_${width},c_limit/`).replace(/\.pdf$/i, '.jpg')
}
