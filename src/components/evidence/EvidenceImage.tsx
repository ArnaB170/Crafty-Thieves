"use client";

import { useState, type ReactNode } from "react";
import type { Evidence } from "@/types/citytrace";
import { evidenceImageSrc } from "@/lib/evidence-image";

/**
 * A real evidence photo (object-cover) when the item has one, otherwise
 * `fallback` — the generated tile. If the file is missing or fails to load
 * (e.g. /evidence/… not added yet), it falls back to the tile instead of
 * showing a broken image.
 */
export default function EvidenceImage({
  item,
  fallback = null,
  className = "absolute inset-0 h-full w-full object-cover",
}: {
  item: Pick<Evidence, "dataUrl" | "imageUrl" | "title">;
  fallback?: ReactNode;
  className?: string;
}) {
  const src = evidenceImageSrc(item);
  // Remember the source that failed, so choosing another item tries again.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!src || failedSrc === src) return <>{fallback}</>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={item.title}
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => setFailedSrc(src)}
      className={className}
    />
  );
}
