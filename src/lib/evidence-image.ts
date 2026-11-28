import type { Evidence } from "@/types/citytrace";

/**
 * The image to show for an evidence item, or null to draw the generated tile.
 *
 * Accepted, in order:
 *  - `dataUrl`: a citizen/official upload — an inline JPEG/PNG/WebP data URL,
 *    or the https URL of the file in Supabase Storage;
 *  - `imageUrl`: a photo shipped with the app under /public/evidence/.
 * Anything else (other schemes, other paths, SVG) is ignored.
 */
export function evidenceImageSrc(item: Pick<Evidence, "dataUrl" | "imageUrl">): string | null {
  for (const candidate of [item.dataUrl, item.imageUrl]) {
    if (typeof candidate !== "string") continue;
    const value = candidate.trim();
    if (/^data:image\/(jpeg|png|webp);base64,/i.test(value)) return value;
    if (/^https:\/\/[^\s"'<>]+$/i.test(value)) return value;
    if (/^\/evidence\/[A-Za-z0-9._-]+\.(jpe?g|png|webp)$/i.test(value) && !value.includes("..")) {
      return value;
    }
  }
  return null;
}
