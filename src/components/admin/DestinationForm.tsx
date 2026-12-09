"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { X, Plus, Upload, FileText, Image as ImageIcon, ChevronDown, ChevronLeft, ChevronRight, CheckCircle, Sparkles, Loader2, Trash2 } from "lucide-react";
import { SupabaseDestination } from "@/lib/supabase";

// ─── Helpers ────────────────────────────────────────────────────────────────

function slugify(str: string) {
  return str.toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-+/g, "-");
}

const MONTHS_ES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

function isoToEs(iso: string): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${parseInt(d)} ${MONTHS_ES[parseInt(m) - 1]} ${y}`;
}

function esDateToIso(es: string, defaultYear?: number): string {
  const months: Record<string, number> = {
    ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, oct: 10, nov: 11, dic: 12
  };
  const parts = es.toLowerCase().trim().split(/\s+/);
  if (parts.length >= 3) {
    const d = parts[0].padStart(2, "0");
    const mStr = parts[1] === "de" ? parts[2] : parts[1]; // Handle "11 de marzo" or "11 marzo"
    const m = String(months[mStr.slice(0, 3)] ?? 1).padStart(2, "0");
    let y = parts[parts.length - 1]; // Assume last part is year

    // If last part is not a 4-digit year (e.g., it was just the month name), use defaultYear
    if (y.length !== 4 || isNaN(Number(y))) {
      y = String(defaultYear || new Date().getFullYear());
    }
    return `${y}-${m}-${d}`;
  }
  return "";
}

function computeTagline(countries: number, cities: number | null, days: number) {
  const c = countries === 1 ? "1 PAÍS" : `${countries} PAÍSES`;
  const d = `${days} DÍA${days !== 1 ? "S" : ""}`;
  if (cities === null) {
    return `${c} · ${d}`;
  }
  const ci = cities === 1 ? "1 CIUDAD" : `${cities} CIUDADES`;
  return `${c} · ${ci} · ${d}`;
}

function previewUrl(path: string | null): string | null {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  return `${process.env.NEXT_PUBLIC_R2_PUBLIC_URL}/${path}`;
}

async function compressImageClient(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new window.Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let { width, height } = img;
        const MAX_WIDTH = 1920;
        const MAX_HEIGHT = 1080;
        
        if (width > MAX_WIDTH || height > MAX_HEIGHT) {
          const ratio = Math.min(MAX_WIDTH / width, MAX_HEIGHT / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(file);
        
        ctx.drawImage(img, 0, 0, width, height);
        
        const isPng = file.type === "image/png";
        canvas.toBlob((blob) => {
          if (blob) {
            resolve(new File([blob], file.name, { type: isPng ? "image/png" : "image/jpeg", lastModified: Date.now() }));
          } else {
            resolve(file);
          }
        }, isPng ? "image/png" : "image/jpeg", 0.85);
      };
      img.onerror = () => resolve(file);
      img.src = e.target?.result as string;
    };
    reader.onerror = () => resolve(file);
    reader.readAsDataURL(file);
  });
}

// ─── Subcomponente: DatePicker ───────────────────────────────────────────────

const MONTHS_LONG = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const DAYS_SHORT = ["Lu", "Ma", "Mi", "Ju", "Vi", "Sá", "Do"];

function DatePicker({ value, onChange, placeholder = "Seleccioná una fecha" }: {
  value: string;
  onChange: (iso: string) => void;
  placeholder?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const parsed = value ? value.split("-").map(Number) : null;
  const selYear = parsed?.[0];
  const selMonth = parsed ? parsed[1] - 1 : undefined;
  const selDay = parsed?.[2];

  const [viewYear, setViewYear] = useState(selYear ?? 2027);
  const [viewMonth, setViewMonth] = useState(selMonth ?? 0);

  // Sincronizar vista si el valor cambia externamente
  useEffect(() => {
    if (parsed) { setViewYear(parsed[0]); setViewMonth(parsed[1] - 1); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  // Cerrar al hacer click fuera
  useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const firstWeekday = (new Date(viewYear, viewMonth, 1).getDay() + 6) % 7; // Lun = 0
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  function prevMonth() {
    if (viewMonth === 0) { setViewYear(y => y - 1); setViewMonth(11); }
    else setViewMonth(m => m - 1);
  }
  function nextMonth() {
    if (viewMonth === 11) { setViewYear(y => y + 1); setViewMonth(0); }
    else setViewMonth(m => m + 1);
  }
  function selectDay(day: number) {
    const m = String(viewMonth + 1).padStart(2, "0");
    const d = String(day).padStart(2, "0");
    onChange(`${viewYear}-${m}-${d}`);
    setOpen(false);
  }

  const displayLabel = value ? isoToEs(value) : null;

  return (
    <div ref={ref} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className={`flex items-center gap-3 px-4 py-3 bg-white/8 border rounded-xl text-sm transition-colors ${open ? "border-[#a66d03]/50 bg-white/10" : "border-white/10 hover:border-white/20"
          }`}
      >
        <span className={displayLabel ? "text-[#f5e6cc] font-semibold" : "text-white/25"}>
          {displayLabel ?? placeholder}
        </span>
        <ChevronDown size={13} className={`text-white/30 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute top-full left-0 mt-2 z-50 bg-[#1E1810]/95 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl p-5 w-72">
          {/* Navegación de mes */}
          <div className="flex items-center justify-between mb-5">
            <button type="button" onClick={prevMonth}
              className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-white/8 text-white/40 hover:text-white/80 transition-colors">
              <ChevronLeft size={15} />
            </button>
            <span className="text-[#f5e6cc] text-sm font-bold tracking-wide">
              {MONTHS_LONG[viewMonth]} {viewYear}
            </span>
            <button type="button" onClick={nextMonth}
              className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-white/8 text-white/40 hover:text-white/80 transition-colors">
              <ChevronRight size={15} />
            </button>
          </div>

          {/* Cabecera días */}
          <div className="grid grid-cols-7 mb-2">
            {DAYS_SHORT.map(d => (
              <span key={d} className="text-center text-[10px] font-bold text-[#a66d03]/60 uppercase tracking-wider py-0.5">
                {d}
              </span>
            ))}
          </div>

          {/* Grilla de días */}
          <div className="grid grid-cols-7 gap-y-0.5">
            {Array.from({ length: firstWeekday }).map((_, i) => <span key={`e${i}`} />)}
            {Array.from({ length: daysInMonth }, (_, i) => i + 1).map(day => {
              const isSelected = selYear === viewYear && selMonth === viewMonth && selDay === day;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => selectDay(day)}
                  className={`aspect-square flex items-center justify-center text-sm rounded-full transition-colors ${isSelected
                    ? "bg-[#a66d03] text-white font-bold shadow-lg"
                    : "text-[#f5e6cc]/60 hover:bg-white/8 hover:text-[#f5e6cc]"
                    }`}
                >
                  {day}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Subcomponente: CustomSelect ────────────────────────────────────────────

interface SelectOption { value: number | null; label: string }

function CustomSelect({ value, onChange, options }: {
  value: number | null;
  onChange: (v: number | null) => void;
  options: SelectOption[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const selected = options.find(o => o.value === value);

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  // Scroll al elemento seleccionado al abrir
  useEffect(() => {
    if (open && listRef.current) {
      const el = listRef.current.querySelector("[data-selected='true']") as HTMLElement;
      if (el) el.scrollIntoView({ block: "nearest" });
    }
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className={`w-full flex items-center justify-between gap-2 px-4 py-3 bg-white/8 border rounded-xl text-sm transition-colors ${open ? "border-[#a66d03]/50 bg-white/10" : "border-white/10 hover:border-white/20"
          }`}
      >
        <span className="text-[#f5e6cc] font-semibold">{selected?.label}</span>
        <ChevronDown size={13} className={`text-white/30 transition-transform duration-200 shrink-0 ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div
          ref={listRef}
          className="absolute top-full left-0 right-0 mt-2 z-50 bg-[#1E1810]/95 backdrop-blur-xl border border-white/10 rounded-xl shadow-2xl overflow-y-auto max-h-52 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {options.map(opt => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                data-selected={isSelected}
                onClick={() => { onChange(opt.value); setOpen(false); }}
                className={`w-full text-left px-4 py-2.5 text-sm transition-colors ${isSelected
                  ? "bg-[#a66d03]/20 text-[#d9bf8f] font-bold"
                  : "text-[#f5e6cc]/65 hover:bg-white/6 hover:text-[#f5e6cc]"
                  }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Subcomponente: FileUploadField ─────────────────────────────────────────

interface FileFieldProps {
  label: string;
  value: string | null;
  folder: "backgrounds" | "portadas" | "maps" | "pdfs" | "videos";
  accept: string;
  slug: string;
  type?: "image" | "pdf";
  compact?: boolean;
  onChange: (path: string | null) => void;
}

function FileUploadField({ label, value, folder, accept, slug, type = "image", compact = false, onChange }: FileFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [imageError, setImageError] = useState(false);

  const preview = type === "image" ? previewUrl(value) : null;
  const filename = value ? value.split("/").pop() : null;

  // Reset image error if value changes
  useEffect(() => {
    setImageError(false);
  }, [value]);

  async function handleFile(file: File) {
    setLoading(true);
    setErr("");
    setImageError(false);

    const slugToUse = slug ? `${slug}-${Date.now()}` : `upload-${Date.now()}`;
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "bin";
    const isPdfOrVideo = type === "pdf" || file.type === "application/pdf" || file.type.startsWith("video/") || ["pdf", "mp4", "mov", "webm"].includes(ext);

    if (isPdfOrVideo) {
      // PDFs y videos: pedir presigned URL y subir directo a R2
      const fd = new FormData();
      fd.append("folder", folder);
      fd.append("slug", slugToUse);
      fd.append("ext", ext);
      fd.append("contentType", file.type);

      const res = await fetch("/api/admin-upload-url", { method: "POST", body: fd });
      if (!res.ok) {
        const d = await res.json();
        setErr(d.error ?? "Error al preparar subida");
        setLoading(false);
        return;
      }
      const { presignedUrl, storagePath } = await res.json();
      const putRes = await fetch(presignedUrl, {
        method: "PUT",
        body: file,
        headers: { "Content-Type": file.type },
      });
      setLoading(false);
      if (!putRes.ok) { setErr("Error al subir archivo"); return; }
      onChange(storagePath);
    } else {
      // Imágenes: subir por servidor con compresión
      const compressedFile = await compressImageClient(file);
      const fd = new FormData();
      fd.append("file", compressedFile);
      fd.append("folder", folder);
      fd.append("slug", slugToUse);

      const res = await fetch("/api/admin-upload-url", { method: "POST", body: fd });
      setLoading(false);
      if (!res.ok) {
        const d = await res.json();
        setErr(d.error ?? "Error al subir archivo");
        return;
      }
      const { storagePath } = await res.json();
      onChange(storagePath);
    }
  }

  const hasFile = (preview && !imageError) || (type === "pdf" && filename);

  return (
    <div>
      <p className="text-xs font-bold text-white/35 uppercase tracking-[0.18em] mb-3">{label}</p>

      {hasFile ? (
        /* ESTADO LLENO: Archivo cargado */
        <div className={`relative group rounded-2xl overflow-hidden shadow-sm border border-white/10 bg-black/20 flex flex-col justify-center items-center ${compact ? 'h-32' : 'aspect-video'}`}>
          {type === "image" ? (
            <div className="absolute inset-0">
              <Image
                src={preview!}
                alt={label}
                fill
                className="object-cover transition-transform duration-500 group-hover:scale-105"
                unoptimized
                onError={() => setImageError(true)}
              />
            </div>
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 gap-3 text-center z-0">
              <FileText size={32} className="text-[#a66d03]" />
              <span className="text-[#f5e6cc]/80 text-sm font-medium break-all line-clamp-2">{filename}</span>
            </div>
          )}

          {/* Botón flotante para cambiar */}
          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-all duration-300 flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 z-10 gap-3">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={loading}
              className="bg-white/10 backdrop-blur-md border border-white/20 text-white px-5 py-2.5 rounded-full hover:bg-[#a66d03] hover:border-[#a66d03] transition-all transform scale-95 group-hover:scale-100 shadow-xl flex items-center gap-2 text-sm font-semibold disabled:opacity-50"
            >
              <Upload size={14} />
              {loading ? "Subiendo..." : "Cambiar archivo"}
            </button>
            {preview && !imageError && (
              <a
                href={preview}
                target="_blank"
                rel="noopener noreferrer"
                className="text-white bg-black/40 px-5 py-2.5 rounded-full hover:bg-black/60 transition-all transform scale-95 group-hover:scale-100 flex items-center gap-2 text-sm font-semibold backdrop-blur-sm shadow-xl"
                onClick={(e) => e.stopPropagation()}
              >
                {type === "pdf" ? "Abrir archivo PDF" : "Ver imagen original"}
              </a>
            )}
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onChange(null); }}
              disabled={loading}
              className="bg-red-500/80 text-white px-5 py-2.5 rounded-full hover:bg-red-600 transition-all transform scale-95 group-hover:scale-100 shadow-xl flex items-center gap-2 text-sm font-semibold backdrop-blur-sm disabled:opacity-50"
            >
              <Trash2 size={14} />
              Eliminar
            </button>
          </div>
        </div>
      ) : (
        /* ESTADO VACÍO: Dropzone dashed */
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={loading}
          className={`w-full flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-white/15 hover:border-[#a66d03]/50 hover:bg-[#a66d03]/5 transition-all duration-300 disabled:opacity-50 group ${compact ? 'h-32 py-2' : 'aspect-video'}`}
        >
          <div className="w-12 h-12 rounded-full bg-white/5 group-hover:bg-[#a66d03]/20 flex items-center justify-center transition-colors">
            <Upload size={20} className="text-white/40 group-hover:text-[#a66d03] transition-colors" />
          </div>
          <div className="flex flex-col items-center gap-1">
            <span className="text-white/70 text-sm font-semibold group-hover:text-[#d9bf8f] transition-colors">
              {loading ? "Subiendo archivo..." : `Subir ${type === "pdf" ? "documento PDF" : "imagen"}`}
            </span>
            <span className="text-white/30 text-xs">
              Hacé click o arrastrá tu archivo acá
            </span>
          </div>
        </button>
      )}

      {err && <p className="text-red-400 text-xs mt-2 font-medium">{err}</p>}

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
      />
    </div>
  );
}

// ─── Subcomponente: Toggle ───────────────────────────────────────────────────

function Toggle({ checked, onChange, label, disabled = false }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={() => !disabled && onChange(!checked)}
      disabled={disabled}
      className={`flex items-center gap-3 transition-opacity ${disabled ? "opacity-40 cursor-not-allowed" : ""}`}
    >
      <div className={`relative w-10 h-5 rounded-full transition-colors duration-300 ${checked ? "bg-[#a66d03]" : "bg-white/12"}`}>
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all duration-300 ${checked ? "left-[22px]" : "left-0.5"}`} />
      </div>
      <span className="text-[#f5e6cc]/60 text-sm font-semibold">{label}</span>
    </button>
  );
}

// ─── Formulario principal ────────────────────────────────────────────────────

interface Props {
  initial?: Partial<SupabaseDestination>;
  id?: number;
}

const REGIONS = [
  { value: "europa", label: "Europa" },
  { value: "america", label: "América" },
  { value: "asia", label: "Asia" },
  { value: "africa-mo", label: "África y Medio Oriente" },
  { value: "oceania", label: "Oceanía" },
];

const BADGES = [
  { value: "ninguno", label: "Ninguno" },
  { value: "agotado", label: "Cupos Agotados" },
  { value: "ultimos", label: "Últimos Cupos" },
  { value: "nuevo", label: "Nuevo" },
  { value: "popular", label: "Popular" },
];

export default function DestinationForm({ initial, id }: Props) {
  const router = useRouter();

  // Básico
  const [title, setTitle] = useState(initial?.title ?? "");
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [slugManual, setSlugManual] = useState(false);
  const [description, setDescription] = useState(initial?.description ?? "");
  const [region, setRegion] = useState<string>(initial?.region ?? "europa");
  const [badge, setBadge] = useState<string | null>(initial?.badge ?? null);

  // Detalles del viaje
  const [year, setYear] = useState(initial?.year ?? 2027);
  const [countries, setCountries] = useState(initial?.countries ?? 1);
  const [cities, setCities] = useState<number | null>(initial?.cities ?? null);
  const [days, setDays] = useState(initial?.days ?? 1);
  const [depIso, setDepIso] = useState(esDateToIso(initial?.departure_date ?? ""));
  const [retIso, setRetIso] = useState(esDateToIso(initial?.return_date ?? ""));
  const [depCity, setDepCity] = useState(initial?.departure_city ?? "Buenos Aires");

  // Archivos
  const [heroPath, setHeroPath] = useState<string | null>(initial?.hero_path ?? null);
  const [coverPath, setCoverPath] = useState<string | null>(initial?.cover_path ?? null);
  const [mapPath, setMapPath] = useState<string | null>(initial?.map_path ?? null);
  const [itineraryPath, setItineraryPath] = useState<string | null>(initial?.itinerary_path ?? null);

  // Qué incluye
  const [includes, setIncludes] = useState<string[]>((initial?.includes as string[]) ?? []);
  const [newInclude, setNewInclude] = useState("");

  // Videos
  const [videos, setVideos] = useState<string[]>((initial?.video_urls as string[]) ?? []);
  const [newVideo, setNewVideo] = useState("");
  const videoFileRef = useRef<HTMLInputElement>(null);
  const [uploadingVideo, setUploadingVideo] = useState(false);

  // Config
  const [active, setActive] = useState(initial?.active ?? true);
  const [featured, setFeatured] = useState(initial?.featured ?? false);
  const [partner, setPartner] = useState(initial?.partner ?? false);

  // Estado de guardado y generacion
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatingStatus, setGeneratingStatus] = useState("");

  // ── Auto-slug y title ──────────────────────────────────────────────────────
  function handleTitleChange(val: string) {
    setTitle(val);
    if (!slugManual) setSlug(slugify(val));
  }

  // ── Renderizado de páginas clave para Gemini Vision u OCR en navegador ──
  async function renderPdfPagesInBrowser(pathOrUrl: string): Promise<{ canvases: HTMLCanvasElement[]; jpegs: string[] }> {
    const sameOriginUrl = pathOrUrl.startsWith("http")
      ? pathOrUrl.includes("r2.dev/")
        ? `/r2-media/${pathOrUrl.split("r2.dev/")[1]}`
        : pathOrUrl
      : `/r2-media/${pathOrUrl.replace(/^\/r2-media\//, "").replace(/^\//, "")}`;

    setGeneratingStatus("Descargando PDF para lectura...");
    const pdfRes = await fetch(sameOriginUrl);
    if (!pdfRes.ok) {
      throw new Error("No se pudo descargar el PDF para analizarlo.");
    }
    const buffer = await pdfRes.arrayBuffer();

    const { getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const totalPages = pdf.numPages || 1;
    // Leer primeras 3 páginas (portada, fechas, intro) + últimas 2 páginas (incluye / tarifas / cierre)
    const pagesToRead = Array.from(
      new Set([
        1,
        ...(totalPages >= 2 ? [2] : []),
        ...(totalPages >= 3 ? [3] : []),
        ...(totalPages >= 5 ? [totalPages - 1] : []),
        ...(totalPages >= 4 ? [totalPages] : []),
      ])
    ).sort((a, b) => a - b);

    const canvases: HTMLCanvasElement[] = [];
    const jpegs: string[] = [];

    for (let i = 0; i < pagesToRead.length; i++) {
      const pageNum = pagesToRead[i];
      setGeneratingStatus(`Preparando página ${i + 1}/${pagesToRead.length}...`);
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1.6 });
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      // Rellenar fondo blanco para que transparencias del PDF no queden negras al pasar a JPEG/OCR
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx as any, viewport } as any).promise;
      canvases.push(canvas);
      jpegs.push(canvas.toDataURL("image/jpeg", 0.78));
    }

    return { canvases, jpegs };
  }

  async function runLocalTesseractOnCanvases(canvases: HTMLCanvasElement[]): Promise<string> {
    const { createWorker } = await import("tesseract.js");
    const worker = await createWorker("spa");
    const chunks: string[] = [];
    try {
      for (let i = 0; i < canvases.length; i++) {
        setGeneratingStatus(`Leyendo texto OCR (pág. ${i + 1}/${canvases.length})...`);
        const ocrRes = await worker.recognize(canvases[i]);
        if (ocrRes?.data?.text) {
          chunks.push(ocrRes.data.text);
        }
      }
    } finally {
      await worker.terminate();
    }
    return chunks.join("\n\n");
  }

  // ── Autocompletar con IA / Lector PDF nativo + Gemini Vision + fallback OCR ──
  async function handleGenerateAI() {
    if (!itineraryPath) return;
    setIsGenerating(true);
    setGeneratingStatus("Analizando PDF...");
    try {
      const pdfUrl = itineraryPath.startsWith("http")
        ? itineraryPath
        : `${process.env.NEXT_PUBLIC_R2_PUBLIC_URL}/${itineraryPath}`;

      const res = await fetch("/api/admin-autocomplete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ itineraryPath, pdfUrl }),
      });

      let payload = await res.json().catch(() => ({}));

      // Si es un PDF escaneado / sin capa de texto (o > 8MB en Canva), renderizar páginas en JPEG liviano
      if (res.ok && payload?.needsOcr) {
        const { canvases, jpegs } = await renderPdfPagesInBrowser(itineraryPath);

        // 1. Si hay GEMINI_API_KEY en Vercel, enviar los JPEGs livianos (~700KB total) a Gemini Vision
        let visionPayload: any = null;
        if (payload.hasGeminiKey && jpegs.length > 0) {
          setGeneratingStatus("Analizando imágenes del PDF con Gemini IA...");
          const resVision = await fetch("/api/admin-autocomplete", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({ itineraryPath, pdfUrl, pageImages: jpegs }),
          });
          visionPayload = await resVision.json().catch(() => ({}));
          if (resVision.ok && visionPayload?.ok && visionPayload?.data) {
            payload = visionPayload;
          }
        }

        // 2. Si Gemini no está configurado o rechazó la clave, usar Tesseract OCR local en español
        if (!payload?.ok) {
          if (visionPayload?.geminiError) {
            console.warn("Gemini Vision warning:", visionPayload.geminiError);
          }
          const ocrText = await runLocalTesseractOnCanvases(canvases);
          if (!ocrText || ocrText.trim().length < 15) {
            throw new Error(
              visionPayload?.geminiError ||
                "No se pudo detectar texto legible en el PDF escaneado."
            );
          }

          setGeneratingStatus("Estructurando datos del programa...");
          const res2 = await fetch("/api/admin-autocomplete", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({ itineraryPath, pdfUrl, extractedText: ocrText }),
          });
          payload = await res2.json().catch(() => ({}));
          if (!res2.ok) {
            throw new Error(payload.error || "No se pudo autocompletar desde el OCR del PDF.");
          }
          if (visionPayload?.geminiError) {
            alert(
              `Nota: se usó OCR local porque ${visionPayload.geminiError}\nRevisá los campos autocompletados antes de guardar.`
            );
          }
        }
      } else if (!res.ok) {
        throw new Error(payload.error || "No se pudo autocompletar desde el PDF.");
      }

      const data = payload.data || payload;

      if (data.title) handleTitleChange(data.title);
      if (data.region) setRegion(data.region);
      if (data.description) setDescription(data.description);
      if (data.year) setYear(Number(data.year));
      if (data.countries) setCountries(Number(data.countries));
      if (data.cities !== undefined) setCities(data.cities === null ? null : Number(data.cities));
      if (data.days) setDays(Number(data.days));
      if (data.departure_date) {
        const parsedDep = esDateToIso(data.departure_date, Number(data.year) || year);
        if (parsedDep) setDepIso(parsedDep);
      }
      if (data.return_date) {
        const parsedRet = esDateToIso(data.return_date, Number(data.year) || year);
        if (parsedRet) setRetIso(parsedRet);
      }
      if (data.includes && Array.isArray(data.includes) && data.includes.length > 0) {
        setIncludes(data.includes);
      }
    } catch (e: any) {
      alert(e?.message || "Error autocompletando el destino.");
      console.error(e);
    } finally {
      setIsGenerating(false);
      setGeneratingStatus("");
    }
  }

  // ── Tagline auto ───────────────────────────────────────────────────────────
  const tagline = computeTagline(countries, cities, days);

  // ── Includes ───────────────────────────────────────────────────────────────
  function addInclude() {
    const val = newInclude.trim();
    if (!val || includes.includes(val)) return;
    setIncludes((p) => [...p, val]);
    setNewInclude("");
  }

  // ── Videos ────────────────────────────────────────────────────────────────
  async function uploadVideoFile(file: File) {
    setUploadingVideo(true);

    const fd = new FormData();
    fd.append("folder", "videos");
    const slugToUse = slug ? `${slug}-${Date.now()}` : `video-${Date.now()}`;
    fd.append("slug", slugToUse);
    fd.append("ext", file.name.split(".").pop()?.toLowerCase() ?? "mp4");
    fd.append("contentType", file.type);

    const res = await fetch("/api/admin-upload-url", { method: "POST", body: fd });

    if (!res.ok) {
      setUploadingVideo(false);
      const d = await res.json().catch(() => ({}));
      alert(`Error al preparar subida de video: ${d.error ?? "Sin detalle"}`);
      return;
    }

    const { presignedUrl, storagePath } = await res.json();

    const putRes = await fetch(presignedUrl, {
      method: "PUT",
      body: file,
      headers: { "Content-Type": file.type },
    });

    setUploadingVideo(false);

    if (!putRes.ok) {
      alert("Error al subir archivo de video a R2");
      return;
    }

    setVideos((p) => [...p, storagePath]);
  }

  // ── Guardar ────────────────────────────────────────────────────────────────
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!retIso) { setSaveErr("La fecha de regreso es obligatoria."); return; }
    setSaving(true);
    setSaveErr("");

    const departureDate = isoToEs(depIso) || "";
    const returnDate = retIso ? isoToEs(retIso) : null;

    const payload = {
      slug, title, tagline, description, region,
      year, countries, cities, days,
      departure_date: departureDate,
      return_date: returnDate,
      departure_city: depCity,
      hero_path: heroPath,
      cover_path: coverPath,
      map_path: mapPath,
      itinerary_path: itineraryPath,
      whatsapp_url: "https://wa.me/5493512123128",
      video_urls: videos,
      includes,
      active, featured, partner, badge,
    };

    const res = await fetch(id ? `/api/admin-destination?id=${id}` : "/api/admin-destination", {
      method: id ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    setSaving(false);

    if (!res.ok) { setSaveErr(data.error ?? "Error al guardar"); return; }

    // Revalidar ISR
    await fetch(`/api/revalidate?secret=grupales-seed-2026&path=/destinos/${slug}`, { method: "POST" });
    router.push("/admin/destinos");
  }

  // ── Estilos ────────────────────────────────────────────────────────────────
  const input = "w-full bg-white/8 border border-white/10 rounded-xl px-4 py-3 text-[#f5e6cc] text-sm outline-none focus:border-[#a66d03]/50 transition-colors placeholder:text-white/20";
  const card = "bg-white/5 border border-white/8 rounded-2xl";
  const cardH = "px-6 py-4 border-b border-white/6";
  const cardB = "px-6 py-6 space-y-5";
  const label = "block text-xs font-bold text-white/35 uppercase tracking-[0.18em] mb-2";

  return (
    <form onSubmit={handleSubmit} className="space-y-5">

      {/* ── 0. Inteligencia Artificial ────────────────────────────────────── */}
      <div className={`${card} shadow-[0_0_25px_rgba(217,191,143,0.05)] border-[#a66d03]/30 border-2`}>
        <div className={cardH}>
          <h3 className="text-sm font-bold text-[#f5e6cc] uppercase tracking-widest flex items-center gap-2">
            <Sparkles size={16} className="text-[#a66d03]" /> Asistente de IA
          </h3>
          <p className="text-white/40 text-xs mt-0.5">Subí el PDF del itinerario y la IA rellenará el formulario automáticamente.</p>
        </div>
        <div className={cardB}>
          <div className="flex flex-col md:flex-row gap-6 items-start">
            <div className="flex-1 w-full relative z-10">
              <FileUploadField
                label="Itinerario (PDF)"
                value={itineraryPath}
                folder="pdfs"
                accept=".pdf"
                slug={slug}
                type="pdf"
                compact
                onChange={setItineraryPath}
              />
            </div>
            <div className="flex-1 w-full flex flex-col justify-center mt-2 md:mt-8">
              <button
                type="button"
                onClick={handleGenerateAI}
                disabled={!itineraryPath || isGenerating}
                className="w-full flex items-center justify-center gap-2 py-4 px-6 rounded-xl bg-gradient-to-r from-[#a66d03]/20 to-[#a66d03]/40 border border-[#a66d03]/50 text-[#f5e6cc] font-bold text-sm uppercase tracking-widest hover:from-[#a66d03]/40 hover:to-[#a66d03]/60 transition-all duration-300 disabled:opacity-30 disabled:cursor-not-allowed group"
              >
                {isGenerating ? (
                  <>
                    <Loader2 size={18} className="animate-spin text-[#d9bf8f]" /> {generatingStatus || "Procesando con IA..."}
                  </>
                ) : (
                  <>
                    <Sparkles size={18} className="text-[#d9bf8f] group-hover:scale-110 transition-transform" /> Autocompletar Destino
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ── 1. Información básica ────────────────────────────────────────── */}
      <div className={card}>
        <div className={cardH}>
          <h3 className="text-sm font-bold text-[#f5e6cc] uppercase tracking-widest">Información básica</h3>
        </div>
        <div className={cardB}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Título */}
            <div>
              <label className={label}>Título <span className="text-red-400">*</span></label>
              <input
                className={input}
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                required
                placeholder="Alma Europea"
              />
            </div>

            {/* Región */}
            <div>
              <label className={label}>Región <span className="text-red-400">*</span></label>
              <CustomSelect
                value={
                  REGIONS.findIndex(r => r.value === region) !== -1
                    ? REGIONS.findIndex(r => r.value === region)
                    : 0
                }
                onChange={(index) => {
                  if (index !== null) {
                    setRegion(REGIONS[index].value);
                  }
                }}
                options={REGIONS.map((r, i) => ({ value: i, label: r.label }))}
              />
            </div>

            {/* Etiqueta (Badge) */}
            <div>
              <label className={label}>Etiqueta (Badge) Promocional</label>
              <CustomSelect
                value={
                  BADGES.findIndex(b => b.value === (badge || "ninguno")) !== -1
                    ? BADGES.findIndex(b => b.value === (badge || "ninguno"))
                    : 0
                }
                onChange={(index) => {
                  if (index !== null) {
                    const val = BADGES[index].value;
                    setBadge(val === "ninguno" ? null : val);
                  }
                }}
                options={BADGES.map((b, i) => ({ value: i, label: b.label }))}
              />
            </div>
          </div>

          {/* Descripción */}
          <div>
            <label className={label}>Descripción</label>
            <textarea
              className={`${input} min-h-[90px] resize-y`}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Descripción del destino..."
            />
          </div>
        </div>
      </div>

      {/* ── 2. Detalles del viaje ────────────────────────────────────────── */}
      <div className={card}>
        <div className={cardH}>
          <h3 className="text-sm font-bold text-[#f5e6cc] uppercase tracking-widest">Detalles del viaje</h3>
          <p className="text-white/25 text-xs mt-0.5">El tagline se genera automáticamente.</p>
        </div>
        <div className={cardB}>

          {/* Tagline preview */}
          <div className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#a66d03]/15 border border-[#a66d03]/30 rounded-full">
            <span className="text-[#d9bf8f] text-xs font-black uppercase tracking-widest">{tagline}</span>
          </div>

          {/* Configuración cuantitativa */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6 mb-8 mt-2">
            <div>
              <label className={label}>Año del viaje <span className="text-red-400">*</span></label>
              <CustomSelect
                value={year}
                onChange={(v) => setYear(v as number)}
                options={[2025, 2026, 2027, 2028].map(y => ({ value: y, label: String(y) }))}
              />
            </div>
            <div>
              <label className={label}>Cantidad de países <span className="text-red-400">*</span></label>
              <CustomSelect
                value={countries}
                onChange={(v) => setCountries(v as number)}
                options={Array.from({ length: 15 }, (_, i) => i + 1).map(n => ({
                  value: n, label: `${n} ${n === 1 ? "país" : "países"}`
                }))}
              />
            </div>
            <div>
              <label className={label}>Cantidad de ciudades</label>
              <CustomSelect
                value={cities}
                onChange={(v) => setCities(v)}
                options={[
                  { value: null, label: "Ninguna (Ocultar)" },
                  ...Array.from({ length: 25 }, (_, i) => i + 1).map(n => ({
                    value: n, label: `${n} ${n === 1 ? "ciudad" : "ciudades"}`
                  }))
                ]}
              />
            </div>
            <div>
              <label className={label}>Duración total <span className="text-red-400">*</span></label>
              <CustomSelect
                value={days}
                onChange={(v) => setDays(v as number)}
                options={Array.from({ length: 35 }, (_, i) => i + 1).map(n => ({
                  value: n, label: `${n} ${n === 1 ? "día" : "días"}`
                }))}
              />
            </div>
          </div>

          {/* Fechas */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Fecha de salida */}
            <div>
              <label className={label}>Fecha de salida <span className="text-red-400">*</span></label>
              <DatePicker
                value={depIso}
                onChange={setDepIso}
                placeholder="Seleccioná fecha"
              />
            </div>

            {/* Fecha de regreso (obligatoria) */}
            <div>
              <label className={label}>Fecha de regreso <span className="text-red-400">*</span></label>
              <DatePicker
                value={retIso}
                onChange={setRetIso}
                placeholder="Seleccioná fecha"
              />
              {!retIso && saveErr && (
                <p className="text-red-400 text-xs mt-1">Obligatoria.</p>
              )}
            </div>
          </div>

          {/* Ciudad de Salida */}
          <div className="mt-5">
            <label className={label}>Ciudad de Salida <span className="text-red-400">*</span></label>
            <input
              type="text"
              required
              className={input}
              value={depCity}
              onChange={(e) => setDepCity(e.target.value)}
              placeholder="Ej: Buenos Aires"
            />
          </div>
        </div>
      </div>

      {/* ── 3. Archivos ──────────────────────────────────────────────────── */}
      <div className={card}>
        <div className={cardH}>
          <h3 className="text-sm font-bold text-[#f5e6cc] uppercase tracking-widest">Archivos e imágenes</h3>
        </div>
        <div className="px-6 py-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <FileUploadField
              label="Imagen de fondo (hero)"
              value={heroPath}
              folder="backgrounds"
              accept="image/*"
              slug={slug}
              type="image"
              onChange={setHeroPath}
            />
            <FileUploadField
              label="Portada (card)"
              value={coverPath}
              folder="portadas"
              accept="image/*"
              slug={slug}
              type="image"
              onChange={setCoverPath}
            />
            <FileUploadField
              label="Mapa del recorrido"
              value={mapPath}
              folder="maps"
              accept="image/*"
              slug={`${slug}-map`}
              type="image"
              onChange={setMapPath}
            />
          </div>
        </div>
      </div>

      {/* ── 4. Qué incluye ───────────────────────────────────────────────── */}
      <div className={card}>
        <div className={cardH}>
          <h3 className="text-sm font-bold text-[#f5e6cc] uppercase tracking-widest">Qué incluye</h3>
          <p className="text-white/25 text-xs mt-0.5">Vista previa igual a como se verá en el sitio.</p>
        </div>
        <div className={cardB}>
          {/* Preview igual al sitio: grid de cards con checkmark */}
          {includes.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {includes.map((item, i) => (
                <div key={i} className="flex items-start gap-3 p-4 rounded-xl bg-white/5 border border-white/8 group/item relative">
                  <CheckCircle size={16} className="text-[#a66d03] flex-shrink-0 mt-0.5" />
                  <span className="text-[#f5e6cc]/70 text-sm leading-snug flex-1">{item}</span>
                  <button
                    type="button"
                    onClick={() => setIncludes((p) => p.filter((_, j) => j !== i))}
                    className="opacity-0 group-hover/item:opacity-100 transition-opacity text-white/25 hover:text-red-400 shrink-0"
                  >
                    <X size={13} strokeWidth={2.5} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Input */}
          <div className="flex gap-2">
            <input
              className={`${input} flex-1`}
              value={newInclude}
              onChange={(e) => setNewInclude(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addInclude())}
              placeholder="Ej: Vuelos internacionales incluidos"
            />
            <button
              type="button"
              onClick={addInclude}
              disabled={!newInclude.trim()}
              className="px-4 py-3 bg-[#a66d03]/20 border border-[#a66d03]/30 text-[#d9bf8f] rounded-xl hover:bg-[#a66d03]/30 transition-colors disabled:opacity-40 flex items-center gap-1.5 text-sm font-semibold whitespace-nowrap"
            >
              <Plus size={15} /> Agregar
            </button>
          </div>
          <p className="text-white/20 text-xs">Presioná Enter o el botón para agregar cada ítem.</p>
        </div>
      </div>

      {/* ── 5. Videos testimonios ────────────────────────────────────────── */}
      <div className={card}>
        <div className={cardH}>
          <h3 className="text-sm font-bold text-[#f5e6cc] uppercase tracking-widest">Videos del destino</h3>
          <p className="text-white/25 text-xs mt-0.5">Subí videos testimoniales en formato vertical directos a Cloudflare R2.</p>
        </div>
        <div className={cardB}>
          {/* Lista de videos */}
          {videos.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {videos.map((v, i) => {
                const isFeatured = v.startsWith("featured::");
                const rawUrl = isFeatured ? v.replace("featured::", "") : v;
                const isSocial = rawUrl.includes("youtube.com") || rawUrl.includes("youtu.be");
                const label = isSocial ? rawUrl : (rawUrl.split("/").pop() ?? rawUrl);
                const fullUrl = isSocial ? rawUrl : (rawUrl.startsWith("http") ? rawUrl : `${process.env.NEXT_PUBLIC_R2_PUBLIC_URL}/${rawUrl}`);
                
                return (
                  <div key={i} className="relative group rounded-xl overflow-hidden border border-white/10 bg-black/40 aspect-[9/16] flex flex-col justify-between">
                    {!isSocial ? (
                      <video src={isFeatured ? previewUrl(rawUrl)! : fullUrl} className="w-full h-full object-cover absolute inset-0 z-0" preload="metadata" muted playsInline />
                    ) : (
                      <div className="absolute inset-0 z-0 bg-black/60 flex items-center justify-center text-xs text-white/50 p-2 text-center truncate">
                        YouTube Embed
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/40 z-10 opacity-0 group-hover:opacity-100 transition-opacity duration-200" />
                    
                    {/* Botón de Destaque en Home */}
                    <button
                      type="button"
                      onClick={() => {
                        setVideos((p) =>
                          p.map((urlStr, j) => {
                            if (j !== i) return urlStr;
                            return isFeatured ? rawUrl : `featured::${rawUrl}`;
                          })
                        );
                      }}
                      className={`absolute top-2 left-2 z-30 w-8 h-8 rounded-full flex items-center justify-center transition-all duration-200 shadow-lg ${
                        isFeatured
                          ? "bg-amber-500 text-white opacity-100"
                          : "bg-black/60 text-white/60 hover:text-white hover:bg-[#a66d03] opacity-0 group-hover:opacity-100"
                      }`}
                      title={isFeatured ? "Destacado en el Home" : "Destacar en el Home"}
                    >
                      <Sparkles size={13} className={isFeatured ? "animate-pulse" : ""} />
                    </button>

                    <span className="text-[10px] text-white/60 font-mono p-2 truncate z-20 w-full relative">{label}</span>
                    
                    <button
                      type="button"
                      onClick={() => setVideos((p) => p.filter((_, j) => j !== i))}
                      className="absolute top-2 right-2 z-30 w-8 h-8 rounded-full bg-red-600/90 text-white flex items-center justify-center hover:bg-red-700 transition-colors shadow-lg opacity-0 group-hover:opacity-100 duration-200"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Subida de Archivos de Video */}
          <div className="mt-4">
            <input
              type="file"
              accept="video/*"
              ref={videoFileRef}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  uploadVideoFile(file);
                  if (videoFileRef.current) videoFileRef.current.value = "";
                }
              }}
              className="hidden"
            />
            
            <button
              type="button"
              disabled={uploadingVideo}
              onClick={() => videoFileRef.current?.click()}
              className="w-full flex flex-col items-center justify-center gap-3 py-8 rounded-2xl border-2 border-dashed border-white/15 hover:border-[#a66d03]/50 hover:bg-[#a66d03]/5 transition-all duration-300 disabled:opacity-50 group cursor-pointer"
            >
              {uploadingVideo ? (
                <>
                  <Loader2 className="animate-spin text-[#a66d03]" size={28} />
                  <p className="text-sm font-semibold text-[#f5e6cc]/70">Subiendo video a Cloudflare R2...</p>
                </>
              ) : (
                <>
                  <Upload className="text-[#a66d03] group-hover:scale-110 transition-transform duration-300" size={28} />
                  <div>
                    <p className="text-sm font-bold text-[#f5e6cc] uppercase tracking-wider text-center">Subir Video Testimonio</p>
                    <p className="text-xs text-white/25 mt-1 text-center">Arrastrá un archivo o hacé clic para seleccionar. Formato MP4, MOV. Máximo 100MB.</p>
                  </div>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* ── 6. Configuración ─────────────────────────────────────────────── */}
      <div className={card}>
        <div className={cardH}>
          <h3 className="text-sm font-bold text-[#f5e6cc] uppercase tracking-widest">Configuración</h3>
        </div>
        <div className="px-6 py-6 flex flex-wrap gap-8">
          <Toggle checked={active} onChange={setActive} label="Visible en el sitio" />
          <Toggle checked={featured} onChange={setFeatured} label="Destacado en home" />
          <Toggle checked={partner} onChange={setPartner} label="Salida partner" disabled={true} />
        </div>
      </div>

      {/* ── Acciones ──────────────────────────────────────────────────────── */}
      {saveErr && (
        <div className="px-5 py-3.5 bg-red-500/10 border border-red-500/25 rounded-xl text-red-400 text-sm font-semibold">
          {saveErr}
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3 pb-4">
        <button
          type="submit"
          disabled={saving}
          className="w-full sm:w-auto px-10 py-4 btn-gold text-white text-sm font-bold uppercase tracking-widest rounded-full disabled:opacity-50"
        >
          {saving ? "Guardando..." : id ? "Guardar cambios" : "Crear destino"}
        </button>
        <button
          type="button"
          onClick={() => router.push("/admin/destinos")}
          className="w-full sm:w-auto px-10 py-4 border border-white/12 text-white/40 text-sm font-bold uppercase tracking-widest rounded-full hover:border-white/25 hover:text-white/65 transition-all"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
