"use client";

export const ACCEPTED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/jpg"] as const;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

/** Validates an uploaded image (type + size). Returns an error message or null. */
export function validateImageFile(file: File, maxBytes = MAX_IMAGE_BYTES): string | null {
  const okType = (ACCEPTED_IMAGE_TYPES as readonly string[]).includes(file.type) || /\.(png|jpe?g)$/i.test(file.name);
  if (!okType) return "Please upload a PNG or JPG image.";
  if (file.size > maxBytes) return `Image is too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Maximum is ${Math.round(maxBytes / 1024 / 1024)} MB.`;
  if (file.size === 0) return "The file is empty.";
  return null;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not read this image. It may be corrupted."));
    img.src = src;
  });
}

/**
 * Re-encodes an image to a JPEG data URL no larger than `maxSize` px on its longest side.
 * Re-encoding also strips metadata (EXIF/location) and any non-image payload.
 */
export async function resizeImageToDataUrl(file: File | Blob, maxSize = 512, quality = 0.82): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available in this browser.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}
