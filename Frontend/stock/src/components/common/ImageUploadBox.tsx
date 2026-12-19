import React, { useCallback, useEffect, useRef, useState } from "react";

/* ============================================================
   ICONS
   ============================================================ */
const Icon = {
  upload: (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5" />
      <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
    </svg>
  ),
  edit: (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  ),
  trash: (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14" />
    </svg>
  ),
  rotL: (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 4v6h6" />
      <path d="M3.5 14a9 9 0 1 0 2.1-9.4L3 10" />
    </svg>
  ),
  rotR: (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 4v6h-6" />
      <path d="M20.5 14a9 9 0 1 1-2.1-9.4L21 10" />
    </svg>
  ),
  flip: (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3v18" strokeDasharray="2 3" />
      <path d="M8 7 3 17h5Z" />
      <path d="m16 7 5 10h-5Z" />
    </svg>
  ),
  close: (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  ),
};

/* ============================================================
   EDITOR (crop / zoom / rotate / flip) - pop up window
   ============================================================ */
const STAGE_W = 520;
const STAGE_H = 340;
const PAD = 28;

type Ratio = { label: string; value: number };

const ImageEditorModal: React.FC<{
  src: string;
  title: string;
  boxAspect: number;
  onCancel: () => void;
  onApply: (dataUrl: string) => void;
}> = ({ src, title, boxAspect, onCancel, onApply }) => {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [nat, setNat] = useState({ w: 0, h: 0 });

  const [aspect, setAspect] = useState(boxAspect);
  const [zoom, setZoom] = useState(1);
  const [angle, setAngle] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  const drag = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);

  const ratios: Ratio[] = [
    { label: "Box", value: boxAspect },
    { label: "1:1", value: 1 },
    { label: "4:3", value: 4 / 3 },
    { label: "16:9", value: 16 / 9 },
  ];

  // crop frame (always centred in the stage)
  const maxW = STAGE_W - PAD * 2;
  const maxH = STAGE_H - PAD * 2;
  let frameW = maxW;
  let frameH = frameW / aspect;
  if (frameH > maxH) {
    frameH = maxH;
    frameW = frameH * aspect;
  }

  // the image starts "contained" inside the frame
  const baseScale = nat.w ? Math.min(frameW / nat.w, frameH / nat.h) : 1;
  const scale = baseScale * zoom;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const reset = () => {
    setZoom(1);
    setAngle(0);
    setFlipH(false);
    setOffset({ x: 0, y: 0 });
    setAspect(boxAspect);
  };

  const rotateBy = (d: number) => {
    setAngle((a) => {
      let n = a + d;
      if (n > 180) n -= 360;
      if (n < -180) n += 360;
      return n;
    });
  };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { sx: e.clientX, sy: e.clientY, ox: offset.x, oy: offset.y };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    setOffset({
      x: drag.current.ox + (e.clientX - drag.current.sx),
      y: drag.current.oy + (e.clientY - drag.current.sy),
    });
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  const onWheel = (e: React.WheelEvent) => {
    setZoom((z) => Math.min(5, Math.max(0.3, z + (e.deltaY < 0 ? 0.1 : -0.1))));
  };

  const apply = useCallback(() => {
    const img = imgRef.current;
    if (!img) return;
    const outW = 800;
    const k = outW / frameW;
    const outH = Math.round(frameH * k);

    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.imageSmoothingQuality = "high";
    ctx.translate(outW / 2 + offset.x * k, outH / 2 + offset.y * k);
    ctx.rotate((angle * Math.PI) / 180);
    ctx.scale((flipH ? -1 : 1) * scale * k, scale * k);
    ctx.drawImage(img, -nat.w / 2, -nat.h / 2);

    onApply(canvas.toDataURL("image/png"));
  }, [angle, flipH, frameH, frameW, nat.h, nat.w, offset.x, offset.y, onApply, scale]);

  const toolBtn =
    "flex h-8 items-center gap-1.5 rounded-md border border-gray-300 bg-white px-2.5 text-[13px] text-gray-700 transition hover:border-[#7ad4a6] hover:bg-[#eefbf4] active:scale-95";

  return (
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => e.target === e.currentTarget && onCancel()}
    >
      <div className="w-[580px] max-w-full overflow-hidden rounded-xl bg-white shadow-2xl ring-1 ring-black/10">
        {/* header */}
        <div className="flex items-center justify-between bg-[#7ad4a6] px-4 py-2.5">
          <h3 className="text-[15px] font-semibold text-slate-900">Edit {title}</h3>
          <button
            type="button"
            onClick={onCancel}
            className="rounded p-1 text-slate-700 transition hover:bg-black/10"
            aria-label="Close"
          >
            {Icon.close}
          </button>
        </div>

        <div className="p-4">
          {/* stage */}
          <div
            className="relative mx-auto cursor-grab touch-none select-none overflow-hidden rounded-lg active:cursor-grabbing"
            style={{
              width: STAGE_W,
              maxWidth: "100%",
              height: STAGE_H,
              backgroundColor: "#f3f4f6",
              backgroundImage:
                "linear-gradient(45deg,#e5e7eb 25%,transparent 25%),linear-gradient(-45deg,#e5e7eb 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#e5e7eb 75%),linear-gradient(-45deg,transparent 75%,#e5e7eb 75%)",
              backgroundSize: "16px 16px",
              backgroundPosition: "0 0,0 8px,8px -8px,-8px 0",
            }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onWheel={onWheel}
          >
            <img
              ref={imgRef}
              src={src}
              alt=""
              draggable={false}
              onLoad={(e) =>
                setNat({
                  w: e.currentTarget.naturalWidth,
                  h: e.currentTarget.naturalHeight,
                })
              }
              className="pointer-events-none absolute left-1/2 top-1/2 max-w-none"
              style={{
                width: nat.w || undefined,
                height: nat.h || undefined,
                opacity: nat.w ? 1 : 0,
                transform: `translate(-50%,-50%) translate(${offset.x}px,${offset.y}px) rotate(${angle}deg) scale(${flipH ? -scale : scale},${scale})`,
                transformOrigin: "center",
              }}
            />

            {/* dim outside + crop frame */}
            <div
              className="pointer-events-none absolute left-1/2 top-1/2 rounded-sm border-2 border-white"
              style={{
                width: frameW,
                height: frameH,
                transform: "translate(-50%,-50%)",
                boxShadow: "0 0 0 9999px rgba(15,23,42,.55)",
              }}
            >
              {/* rule-of-thirds grid */}
              <div className="absolute inset-0 opacity-60">
                <div className="absolute left-1/3 top-0 h-full w-px bg-white/70" />
                <div className="absolute left-2/3 top-0 h-full w-px bg-white/70" />
                <div className="absolute left-0 top-1/3 h-px w-full bg-white/70" />
                <div className="absolute left-0 top-2/3 h-px w-full bg-white/70" />
              </div>
              {["-left-1 -top-1", "-right-1 -top-1", "-left-1 -bottom-1", "-right-1 -bottom-1"].map((p) => (
                <span key={p} className={`absolute h-2.5 w-2.5 rounded-[2px] bg-[#7ad4a6] ring-1 ring-white ${p}`} />
              ))}
            </div>
          </div>

          <p className="mt-1.5 text-center text-[12px] text-gray-400">
            Drag to move · scroll or use the slider to zoom
          </p>

          {/* controls */}
          <div className="mt-3 grid grid-cols-[70px_1fr_44px] items-center gap-x-3 gap-y-2.5 text-[13px] text-gray-600">
            <span className="text-right">Zoom</span>
            <input
              type="range"
              min={0.3}
              max={5}
              step={0.01}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="accent-[#3fb57c]"
            />
            <span className="tabular-nums text-gray-400">{Math.round(zoom * 100)}%</span>

            <span className="text-right">Rotate</span>
            <input
              type="range"
              min={-180}
              max={180}
              step={1}
              value={angle}
              onChange={(e) => setAngle(Number(e.target.value))}
              className="accent-[#3fb57c]"
            />
            <span className="tabular-nums text-gray-400">{Math.round(angle)}°</span>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              <button type="button" className={toolBtn} onClick={() => rotateBy(-90)}>
                {Icon.rotL} 90°
              </button>
              <button type="button" className={toolBtn} onClick={() => rotateBy(90)}>
                {Icon.rotR} 90°
              </button>
              <button
                type="button"
                className={`${toolBtn} ${flipH ? "border-[#7ad4a6] bg-[#eefbf4]" : ""}`}
                onClick={() => setFlipH((f) => !f)}
              >
                {Icon.flip} Flip
              </button>
            </div>

            <div className="flex items-center gap-1 rounded-md bg-gray-100 p-1">
              {ratios.map((r) => (
                <button
                  key={r.label}
                  type="button"
                  onClick={() => setAspect(r.value)}
                  className={`rounded px-2.5 py-1 text-[12px] transition ${
                    Math.abs(aspect - r.value) < 0.001 && (r.label !== "1:1" || boxAspect !== 1 || true)
                      ? "bg-white font-medium text-gray-800 shadow-sm"
                      : "text-gray-500 hover:text-gray-800"
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* footer */}
        <div className="flex items-center justify-between border-t border-gray-200 bg-gray-50 px-4 py-3">
          <button
            type="button"
            onClick={reset}
            className="text-[13px] text-gray-500 underline-offset-2 hover:text-gray-800 hover:underline"
          >
            Reset
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="h-9 rounded-md border border-gray-300 bg-white px-4 text-[14px] text-gray-700 transition hover:bg-gray-100"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={apply}
              className="h-9 rounded-md bg-[#3fb57c] px-5 text-[14px] font-medium text-white shadow-sm transition hover:bg-[#35a06c] active:scale-95"
            >
              Apply
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================
   UPLOAD BOX
   ============================================================ */
type Props = {
  id: string;
  label: string; // "Logo" | "Seal" | "Sign"
  value: string | null; // data URL of the cropped image
  onChange: (dataUrl: string | null) => void;
  width: number;
  height: number;
  className?: string;
  style?: React.CSSProperties;
};

const ImageUploadBox: React.FC<Props> = ({
  id,
  label,
  value,
  onChange,
  width,
  height,
  className = "",
  style,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [raw, setRaw] = useState<string | null>(null); // image being edited
  const [dragOver, setDragOver] = useState(false);

  const compact = height < 60; // the thin "Sign" box

  const openPicker = () => fileRef.current?.click();

  const readFile = (file?: File | null) => {
    if (!file || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => setRaw(String(reader.result));
    reader.readAsDataURL(file);
  };

  return (
    <>
      <div
        className={`group relative ${className}`}
        style={{ width, height, ...style }}
      >
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            readFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />

        <button
          type="button"
          id={id}
          onClick={() => (value ? setRaw(value) : openPicker())}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            readFile(e.dataTransfer.files?.[0]);
          }}
          title={value ? `Edit ${label}` : `Upload ${label}`}
          className={`flex h-full w-full items-center justify-center overflow-hidden rounded-lg border-2 outline-none transition
            focus-visible:ring-2 focus-visible:ring-[#7ad4a6]/60
            ${
              value
                ? "border-solid border-gray-200 bg-white"
                : dragOver
                  ? "border-dashed border-[#3fb57c] bg-[#dff5e9] text-[#2f9a68]"
                  : "border-dashed border-gray-300 bg-gray-50/70 text-gray-400 hover:border-[#7ad4a6] hover:bg-[#eefbf4] hover:text-[#3fb57c]"
            }`}
        >
          {value ? (
            <img src={value} alt={label} className="h-full w-full object-contain p-1" draggable={false} />
          ) : compact ? (
            <span className="flex items-center gap-2 text-[13px]">
              <span className="scale-75">{Icon.upload}</span>
              Upload {label}
            </span>
          ) : (
            <span className="flex flex-col items-center gap-1.5 px-2 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-sm ring-1 ring-gray-200 transition group-hover:ring-[#7ad4a6]">
                {Icon.upload}
              </span>
              <span className="text-[13px] font-medium">Upload {label}</span>
              <span className="text-[11px] leading-tight opacity-70">PNG, JPG · click or drop</span>
            </span>
          )}
        </button>

        {/* hover actions on a filled box */}
        {value && (
          <div className="absolute right-1 top-1 flex gap-1 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100">
            <button
              type="button"
              onClick={openPicker}
              title="Replace"
              className="flex h-6 w-6 items-center justify-center rounded-full bg-white/95 text-gray-600 shadow ring-1 ring-gray-200 transition hover:text-[#3fb57c]"
            >
              {Icon.edit}
            </button>
            <button
              type="button"
              onClick={() => onChange(null)}
              title="Remove"
              className="flex h-6 w-6 items-center justify-center rounded-full bg-white/95 text-gray-600 shadow ring-1 ring-gray-200 transition hover:text-red-500"
            >
              {Icon.trash}
            </button>
          </div>
        )}
      </div>

      {raw && (
        <ImageEditorModal
          src={raw}
          title={label}
          boxAspect={width / height}
          onCancel={() => setRaw(null)}
          onApply={(url) => {
            onChange(url);
            setRaw(null);
          }}
        />
      )}
    </>
  );
};

export default ImageUploadBox;