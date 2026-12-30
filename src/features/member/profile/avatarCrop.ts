export const AVATAR_ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export function validateImageFile(file: Pick<File, 'type' | 'size'>): string | null {
  if (!AVATAR_ACCEPTED_TYPES.includes(file.type.toLowerCase())) {
    return 'Only PNG, JPG or WebP images are allowed.';
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return 'Image is larger than 5 MB. Choose a smaller file.';
  }
  return null;
}

export interface CropOptions {
  /** Display size of the square crop viewport, in px. */
  viewport: number;
  /** Zoom factor, 1 = image covers the viewport. */
  zoom: number;
  /** Image offset from the viewport center, in viewport px. */
  offsetX: number;
  offsetY: number;
  /** Output square size, in px. */
  outputSize: number;
}

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/**
 * Convert the on-screen zoom/offset into a source rectangle on the natural image.
 * The result stays inside the image bounds so the crop never samples empty pixels.
 */
export function computeCropRect(
  imageWidth: number,
  imageHeight: number,
  options: CropOptions,
): CropRect {
  const { viewport, zoom, offsetX, offsetY } = options;
  const zoomed = Math.max(1, zoom);
  const baseScale = Math.max(viewport / imageWidth, viewport / imageHeight);
  const scale = baseScale * zoomed;
  const visibleSource = viewport / scale;
  const centerX = imageWidth / 2 - offsetX / scale;
  const centerY = imageHeight / 2 - offsetY / scale;
  const half = visibleSource / 2;
  const sx = Math.min(Math.max(0, centerX - half), Math.max(0, imageWidth - visibleSource));
  const sy = Math.min(Math.max(0, centerY - half), Math.max(0, imageHeight - visibleSource));
  return { sx, sy, sw: Math.min(visibleSource, imageWidth), sh: Math.min(visibleSource, imageHeight) };
}

export function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read this image. Try another file.'));
    };
    image.src = url;
  });
}

export async function createCroppedAvatarBlob(
  image: HTMLImageElement,
  options: CropOptions,
): Promise<Blob> {
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  if (!width || !height) throw new Error('Could not read this image. Try another file.');

  const { outputSize } = options;
  const canvas = document.createElement('canvas');
  canvas.width = outputSize;
  canvas.height = outputSize;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Image cropping is not supported in this browser.');

  const rect = computeCropRect(width, height, options);
  context.drawImage(image, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, outputSize, outputSize);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((result) => resolve(result), 'image/jpeg', 0.9),
  );
  if (!blob) throw new Error('Could not prepare the cropped image. Try again.');
  return blob;
}
