"use client";

import { Camera, ImageIcon, LoaderCircle, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { processPhoto, type ProcessedPhoto } from "@/lib/images/compress";
import { RearSilhouette, SideSilhouette } from "./silhouettes";

/**
 * Cámara en vivo con silueta guía encima. Si el navegador no deja usar la
 * cámara (permiso negado, sin HTTPS), se puede tomar la foto con la cámara
 * del sistema o elegirla de la galería.
 * Las fotos de peso se guardan en ALTA calidad (kind "peso_ia").
 */
export function LiveCamera({
  view,
  value,
  onChange,
}: {
  view: "lateral" | "trasera";
  value: ProcessedPhoto | null;
  onChange: (p: ProcessedPhoto) => void;
}) {
  const id = useId();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [live, setLive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preview = useMemo(() => (value ? URL.createObjectURL(value.blob) : null), [value]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  useEffect(() => () => streamRef.current?.getTracks().forEach((t) => t.stop()), []);

  async function openCamera() {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 2560 }, height: { ideal: 1920 } },
        audio: false,
      });
      streamRef.current = stream;
      setLive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });
    } catch {
      setError("No se pudo abrir la cámara aquí. Usa “Cámara del teléfono” o “Galería”.");
    }
  }

  function closeCamera() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setLive(false);
  }

  async function handleBlob(blob: Blob) {
    setBusy(true);
    try {
      onChange(await processPhoto(blob, "peso_ia"));
    } catch {
      setError("No se pudo leer esa foto. Prueba con otra.");
    } finally {
      setBusy(false);
    }
  }

  async function shoot() {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext("2d")!.drawImage(v, 0, 0);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.95));
    closeCamera();
    if (blob) await handleBlob(blob);
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) await handleBlob(f);
  }

  const Silhouette = view === "lateral" ? SideSilhouette : RearSilhouette;
  const btn =
    "flex min-h-14 flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-pasto-900 px-2 text-lg font-bold active:scale-[0.97]";

  return (
    <div className="flex flex-col gap-2">
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border-2 border-pasto-900 bg-tinta">
        {live ? (
          <video ref={videoRef} playsInline muted className="size-full object-cover" />
        ) : value && preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- blob local
          <img src={preview} alt={`Foto ${view}`} className="size-full object-cover" />
        ) : (
          <div className="grid size-full place-items-center">
            {busy && <LoaderCircle aria-label="Procesando" className="size-10 animate-spin text-white" />}
          </div>
        )}
        {(live || !value) && <Silhouette className="pointer-events-none absolute inset-0 m-auto h-[85%] w-[85%] opacity-80" />}
        {live && (
          <button
            type="button"
            onClick={closeCamera}
            aria-label="Cerrar cámara"
            className="absolute right-2 top-2 grid size-12 place-items-center rounded-full bg-white/90"
          >
            <X aria-hidden className="size-7" />
          </button>
        )}
      </div>

      {live ? (
        <button type="button" onClick={shoot} className={`${btn} bg-pasto-700 text-white`}>
          <Camera aria-hidden className="size-7" strokeWidth={2.5} /> Tomar foto {view}
        </button>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={openCamera} className={`${btn} col-span-2 bg-pasto-700 text-white`}>
            <Camera aria-hidden className="size-6" strokeWidth={2.5} />
            {value ? "Repetir con cámara y silueta" : "Abrir cámara con silueta"}
          </button>
          <label htmlFor={`${id}-sys`} className={`${btn} bg-white`}>
            <Camera aria-hidden className="size-6" /> Cámara del teléfono
          </label>
          <input id={`${id}-sys`} type="file" accept="image/*" capture="environment" className="sr-only" onChange={onFile} />
          <label htmlFor={`${id}-gal`} className={`${btn} bg-white`}>
            <ImageIcon aria-hidden className="size-6" /> Galería
          </label>
          <input id={`${id}-gal`} type="file" accept="image/*" className="sr-only" onChange={onFile} />
        </div>
      )}
      {error && <p className="text-base font-bold text-alerta-700">{error}</p>}
    </div>
  );
}
