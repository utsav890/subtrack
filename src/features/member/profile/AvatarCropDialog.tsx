import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Minus, Plus } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { computeCropRect, createCroppedAvatarBlob } from './avatarCrop';

const VIEWPORT = 256;
const OUTPUT_SIZE = 512;

interface AvatarCropDialogProps {
  open: boolean;
  image: HTMLImageElement | null;
  onCancel: () => void;
  onConfirm: (blob: Blob) => void | Promise<void>;
  saving?: boolean;
}

export const AvatarCropDialog: React.FC<AvatarCropDialogProps> = ({
  open,
  image,
  onCancel,
  onConfirm,
  saving = false,
}) => {
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dragState = useRef<{ startX: number; startY: number; originX: number; originY: number } | null>(
    null,
  );

  useEffect(() => {
    if (open) {
      setZoom(1);
      setOffset({ x: 0, y: 0 });
      setError(null);
      setPreparing(false);
    }
  }, [open, image]);

  const naturalWidth = image?.naturalWidth || image?.width || 1;
  const naturalHeight = image?.naturalHeight || image?.height || 1;
  const baseScale = Math.max(VIEWPORT / naturalWidth, VIEWPORT / naturalHeight);

  const clampOffset = useCallback(
    (nextX: number, nextY: number, nextZoom: number) => {
      const scale = baseScale * Math.max(1, nextZoom);
      const maxX = Math.max(0, (naturalWidth * scale - VIEWPORT) / 2);
      const maxY = Math.max(0, (naturalHeight * scale - VIEWPORT) / 2);
      return {
        x: Math.min(maxX, Math.max(-maxX, nextX)),
        y: Math.min(maxY, Math.max(-maxY, nextY)),
      };
    },
    [baseScale, naturalHeight, naturalWidth],
  );

  const handleZoom = (nextZoom: number) => {
    const clamped = Math.min(3, Math.max(1, nextZoom));
    setZoom(clamped);
    setOffset((current) => clampOffset(current.x, current.y, clamped));
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragState.current = {
      startX: event.clientX,
      startY: event.clientY,
      originX: offset.x,
      originY: offset.y,
    };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState.current) return;
    const dx = event.clientX - dragState.current.startX;
    const dy = event.clientY - dragState.current.startY;
    setOffset(
      clampOffset(dragState.current.originX + dx, dragState.current.originY + dy, zoom),
    );
  };

  const handlePointerUp = () => {
    dragState.current = null;
  };

  const handleConfirm = async () => {
    if (!image || preparing || saving) return;
    setPreparing(true);
    setError(null);
    try {
      const blob = await createCroppedAvatarBlob(image, {
        viewport: VIEWPORT,
        zoom,
        offsetX: offset.x,
        offsetY: offset.y,
        outputSize: OUTPUT_SIZE,
      });
      await onConfirm(blob);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not crop this image. Try again.');
    } finally {
      setPreparing(false);
    }
  };

  const scale = baseScale * zoom;
  const renderedWidth = naturalWidth * scale;
  const renderedHeight = naturalHeight * scale;
  const previewRect = image ? computeCropRect(naturalWidth, naturalHeight, {
    viewport: VIEWPORT,
    zoom,
    offsetX: offset.x,
    offsetY: offset.y,
    outputSize: OUTPUT_SIZE,
  }) : null;

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!saving && !preparing) onCancel();
      }}
      title="Crop profile photo"
      description="Drag to reposition and zoom to frame your photo."
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={saving || preparing}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={handleConfirm}
            loading={saving || preparing}
            disabled={!image || saving || preparing}
            leftIcon={!(saving || preparing) ? <Check className="h-4 w-4" /> : undefined}
          >
            {saving ? 'Uploading…' : 'Use this photo'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && (
          <p className="text-body-xs text-danger" role="alert">
            {error}
          </p>
        )}
        <div
          className="relative mx-auto h-64 w-64 max-w-full touch-none overflow-hidden rounded-xl border border-outline-variant bg-surface-container-high cursor-grab active:cursor-grabbing select-none"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          role="img"
          aria-label="Photo crop preview"
        >
          {image && (
            <img
              src={image.src}
              alt=""
              draggable={false}
              className="pointer-events-none absolute max-w-none select-none"
              style={{
                width: `${renderedWidth}px`,
                height: `${renderedHeight}px`,
                left: `${(VIEWPORT - renderedWidth) / 2 + offset.x}px`,
                top: `${(VIEWPORT - renderedHeight) / 2 + offset.y}px`,
              }}
            />
          )}
          <div className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-outline-variant" />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleZoom(zoom - 0.1)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-outline-variant text-on-surface hover:bg-surface-container"
            aria-label="Zoom out"
            disabled={zoom <= 1}
          >
            <Minus className="h-4 w-4" aria-hidden="true" />
          </button>
          <input
            type="range"
            min={1}
            max={3}
            step={0.05}
            value={zoom}
            onChange={(e) => handleZoom(Number(e.target.value))}
            aria-label="Zoom photo"
            className="flex-1 accent-primary"
          />
          <button
            type="button"
            onClick={() => handleZoom(zoom + 0.1)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-outline-variant text-on-surface hover:bg-surface-container"
            aria-label="Zoom in"
            disabled={zoom >= 3}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        {previewRect && (
          <p className="text-center text-[11px] text-on-surface-variant">
            The square frame is what will be saved as your profile photo.
          </p>
        )}
      </div>
    </Modal>
  );
};
