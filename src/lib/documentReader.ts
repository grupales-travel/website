import { parse as parseMrz } from "mrz";

export interface ExtractedDocData {
  documentType?: "Pasaporte" | "DNI" | "Cedula";
  lastName?: string;
  firstName?: string;
  documentNumber?: string;
  passportNumber?: string;
  birthDate?: string; // DD/MM/AAAA
  passportIssueDate?: string; // YYYY-MM-DD
  passportExpiryDate?: string; // YYYY-MM-DD
  gender?: "M" | "F" | "X";
  nationality?: string;
  source?: "ai_vision" | "dni_pdf417" | "mrz_ocr" | "text_ocr";
}

export interface ExtractionResult {
  ok: boolean;
  data: ExtractedDocData | null;
  sourceLabel?: string;
  message?: string;
}

const COUNTRY_CODE_MAP: Record<string, string> = {
  ARG: "Argentina",
  ESP: "España",
  ITA: "Italia",
  URY: "Uruguay",
  CHL: "Chile",
  BRA: "Brasil",
  PRY: "Paraguay",
  BOL: "Bolivia",
  PER: "Perú",
  COL: "Colombia",
  VEN: "Venezuela",
  ECU: "Ecuador",
  MEX: "México",
  USA: "Estados Unidos",
  FRA: "Francia",
  DEU: "Alemania",
  D: "Alemania",
  GBR: "Reino Unido",
  PRT: "Portugal",
  CAN: "Canadá",
  AUS: "Australia",
};

function mapNationality(codeOrName?: string | null): string {
  if (!codeOrName) return "Argentina";
  const upper = codeOrName.trim().toUpperCase();
  if (COUNTRY_CODE_MAP[upper]) return COUNTRY_CODE_MAP[upper];
  // Capitalizar si ya vino como palabra
  return codeOrName.charAt(0).toUpperCase() + codeOrName.slice(1).toLowerCase();
}

function mrzDateToDDMMYYYY(yymmdd?: string | null): string {
  if (!yymmdd || !/^\d{6}$/.test(yymmdd)) return "";
  const yy = parseInt(yymmdd.slice(0, 2), 10);
  const mm = yymmdd.slice(2, 4);
  const dd = yymmdd.slice(4, 6);
  const currentYY = new Date().getFullYear() % 100;
  // Para fecha de nacimiento: si yy > currentYY -> 19xx, sino 20xx
  const year = yy > currentYY ? `19${yymmdd.slice(0, 2)}` : `20${yymmdd.slice(0, 2)}`;
  return `${dd}/${mm}/${year}`;
}

function mrzExpiryToYYYYMMDD(yymmdd?: string | null): string {
  if (!yymmdd || !/^\d{6}$/.test(yymmdd)) return "";
  const yy = yymmdd.slice(0, 2);
  const mm = yymmdd.slice(2, 4);
  const dd = yymmdd.slice(4, 6);
  // Los vencimientos de pasaporte están en 20xx (o 19xx solo si es muy viejo)
  const year = parseInt(yy, 10) > 75 ? `19${yy}` : `20${yy}`;
  return `${year}-${mm}-${dd}`;
}

function normalizeDdMmYyyyToIso(dateStr?: string): string {
  if (!dateStr) return "";
  const clean = dateStr.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  const match = clean.match(/^(\d{2})[\/\-](\d{2})[\/\-](\d{4})$/);
  if (match) {
    return `${match[3]}-${match[2]}-${match[1]}`;
  }
  return "";
}

/**
 * Parsea la cadena cruda del código de barras PDF417 del DNI Argentino.
 * Formato habitual:
 * 00431234567@APELLIDO@NOMBRES@SEXO@35123456@A@15/05/1990@10/06/2018@...
 */
export function parseArgentineDniPdf417(raw: string): ExtractedDocData | null {
  if (!raw || !raw.includes("@")) return null;
  const parts = raw.split("@").map((s) => s.trim());

  // Formato estándar actual (>= 8 campos, el índice 4 es DNI numérico de 7-9 dígitos)
  if (parts.length >= 8 && /^\d{6,9}$/.test(parts[4])) {
    const sex = parts[3].toUpperCase();
    return {
      documentType: "DNI",
      lastName: parts[1].toUpperCase(),
      firstName: parts[2].toUpperCase(),
      gender: sex === "F" ? "F" : sex === "X" ? "X" : "M",
      documentNumber: parts[4].replace(/\D/g, ""),
      birthDate: parts[6],
      nationality: "Argentina",
      source: "dni_pdf417",
    };
  }

  // Formato DNI tarjeta anterior: ""@DNI@EJEMPLAR@...@APELLIDO@NOMBRES@NACIONALIDAD@FECHA_NAC@SEXO@...
  const dniIndex = parts.findIndex((p) => /^\d{7,9}$/.test(p));
  if (dniIndex >= 0 && parts.length >= 9) {
    const datePart = parts.find((p) => /^\d{2}\/\d{2}\/\d{4}$/.test(p)) || "";
    const sexPart = parts.find((p) => p === "M" || p === "F" || p === "X") || "M";
    // Buscar campos de texto en mayúsculas que parezcan apellido/nombre
    const textFields = parts.filter(
      (p) =>
        p.length >= 2 &&
        !/\d/.test(p) &&
        p !== "M" &&
        p !== "F" &&
        p !== "X" &&
        p !== "ARGENTINA" &&
        p.length !== 1
    );
    return {
      documentType: "DNI",
      documentNumber: parts[dniIndex],
      lastName: textFields[0]?.toUpperCase() || "",
      firstName: textFields[1]?.toUpperCase() || "",
      gender: sexPart as "M" | "F" | "X",
      birthDate: datePart,
      nationality: "Argentina",
      source: "dni_pdf417",
    };
  }

  return null;
}

/**
 * Limpia líneas de OCR e intenta encontrar una zona MRZ válida (TD3 Pasaporte 2x44 o TD1 DNI 3x30).
 */
export function parseMrzFromOcrText(rawText: string): ExtractedDocData | null {
  if (!rawText) return null;

  const candidateLines = rawText
    .split(/\r?\n/)
    .map((line) =>
      line
        .toUpperCase()
        .replace(/[«‹]/g, "<")
        .replace(/[^A-Z0-9<]/g, "")
        .trim()
    )
    .filter((line) => line.length >= 24);

  // Buscar pares TD3 (2 líneas ~44 caracteres, línea 1 empieza con P)
  for (let i = 0; i < candidateLines.length - 1; i++) {
    const l1 = candidateLines[i];
    const l2 = candidateLines[i + 1];
    if ((l1.startsWith("P") || l1.includes("<<")) && l1.length >= 38 && l2.length >= 38) {
      const pad1 = l1.slice(0, 44).padEnd(44, "<");
      const pad2 = l2.slice(0, 44).padEnd(44, "<");
      try {
        const res = parseMrz([pad1, pad2], { autocorrect: true });
        if (res.fields && (res.fields.lastName || res.fields.documentNumber)) {
          const personalNum = (res.fields.personalNumber || "").replace(/</g, "").replace(/\D/g, "");
          const docNum = (res.fields.documentNumber || "").replace(/</g, "").trim();
          const sex = res.fields.sex?.toUpperCase();
          return {
            documentType: "Pasaporte",
            lastName: (res.fields.lastName || "").toUpperCase(),
            firstName: (res.fields.firstName || "").toUpperCase(),
            passportNumber: docNum.toUpperCase(),
            documentNumber: personalNum.length >= 7 && personalNum.length <= 9 ? personalNum : "",
            birthDate: mrzDateToDDMMYYYY(res.fields.birthDate),
            passportExpiryDate: mrzExpiryToYYYYMMDD(res.fields.expirationDate),
            gender: sex === "FEMALE" || sex === "F" ? "F" : sex === "NONSPECIFIED" || sex === "X" ? "X" : "M",
            nationality: mapNationality(res.fields.nationality || res.fields.issuingState),
            source: "mrz_ocr",
          };
        }
      } catch {
        // Fallback manual sobre las dos líneas
        if (pad1.startsWith("P") && pad1.includes("<<")) {
          const issuing = pad1.slice(2, 5).replace(/</g, "");
          const namesSection = pad1.slice(5);
          const [rawLast, rawFirst = ""] = namesSection.split("<<");
          const passportNum = pad2.slice(0, 9).replace(/</g, "");
          const nat = pad2.slice(10, 13).replace(/</g, "");
          const birthRaw = pad2.slice(13, 19);
          const sexChar = pad2.slice(20, 21);
          const expRaw = pad2.slice(21, 27);
          const personalRaw = pad2.slice(28, 42).replace(/</g, "").replace(/\D/g, "");

          if (rawLast) {
            return {
              documentType: "Pasaporte",
              lastName: rawLast.replace(/</g, " ").trim(),
              firstName: rawFirst.replace(/</g, " ").trim(),
              passportNumber: passportNum,
              documentNumber: personalRaw.length >= 7 && personalRaw.length <= 9 ? personalRaw : "",
              birthDate: mrzDateToDDMMYYYY(birthRaw),
              passportExpiryDate: mrzExpiryToYYYYMMDD(expRaw),
              gender: sexChar === "F" ? "F" : sexChar === "X" ? "X" : "M",
              nationality: mapNationality(nat || issuing),
              source: "mrz_ocr",
            };
          }
        }
      }
    }
  }

  // Buscar tripletes TD1 (3 líneas ~30 caracteres: DNI Argentino / Cédulas)
  for (let i = 0; i < candidateLines.length - 2; i++) {
    const l1 = candidateLines[i];
    const l2 = candidateLines[i + 1];
    const l3 = candidateLines[i + 2];
    if ((l1.startsWith("ID") || l1.startsWith("I<")) && l1.length >= 26 && l2.length >= 26 && l3.length >= 24) {
      const pad1 = l1.slice(0, 30).padEnd(30, "<");
      const pad2 = l2.slice(0, 30).padEnd(30, "<");
      const pad3 = l3.slice(0, 30).padEnd(30, "<");
      try {
        const res = parseMrz([pad1, pad2, pad3], { autocorrect: true });
        if (res.fields && (res.fields.lastName || res.fields.documentNumber)) {
          const sex = res.fields.sex?.toUpperCase();
          return {
            documentType: "DNI",
            lastName: (res.fields.lastName || "").toUpperCase(),
            firstName: (res.fields.firstName || "").toUpperCase(),
            documentNumber: (res.fields.documentNumber || "").replace(/</g, "").replace(/\D/g, ""),
            birthDate: mrzDateToDDMMYYYY(res.fields.birthDate),
            gender: sex === "FEMALE" || sex === "F" ? "F" : sex === "NONSPECIFIED" || sex === "X" ? "X" : "M",
            nationality: mapNationality(res.fields.nationality || res.fields.issuingState),
            source: "mrz_ocr",
          };
        }
      } catch {
        // Fallback manual TD1
        const docNum = pad1.slice(5, 14).replace(/</g, "").replace(/\D/g, "");
        const birthRaw = pad2.slice(0, 6);
        const sexChar = pad2.slice(7, 8);
        const nat = pad2.slice(15, 18).replace(/</g, "");
        const [rawLast, rawFirst = ""] = pad3.split("<<");
        if (rawLast || docNum) {
          return {
            documentType: "DNI",
            lastName: rawLast.replace(/</g, " ").trim(),
            firstName: rawFirst.replace(/</g, " ").trim(),
            documentNumber: docNum,
            birthDate: mrzDateToDDMMYYYY(birthRaw),
            gender: sexChar === "F" ? "F" : sexChar === "X" ? "X" : "M",
            nationality: mapNationality(nat),
            source: "mrz_ocr",
          };
        }
      }
    }
  }

  return null;
}

/**
 * Fallback heurístico sobre texto libre OCR (cuando la foto no incluye el MRZ completo).
 */
function parsePrintedTextFallback(rawText: string, hint?: string): ExtractedDocData | null {
  if (!rawText || rawText.trim().length < 10) return null;
  const result: ExtractedDocData = { source: "text_ocr" };
  let foundAny = false;

  // Detectar DNI argentino de 7-8 dígitos con o sin puntos
  const dniMatch = rawText.match(/(?:DOCUMENTO|DNI|DOC\.?\s*N[°O]?)\s*[:\-]?\s*(\d{1,2}\.?\d{3}\.?\d{3})/i);
  if (dniMatch) {
    result.documentNumber = dniMatch[1].replace(/\./g, "");
    result.documentType = hint === "pasaporte" ? "Pasaporte" : "DNI";
    foundAny = true;
  }

  // Detectar número de pasaporte argentino (3 letras + 6 dígitos, ej AAB123456)
  const passMatch = rawText.match(/\b([A-Z]{3}\d{6})\b/);
  if (passMatch) {
    result.passportNumber = passMatch[1];
    result.documentType = "Pasaporte";
    foundAny = true;
  }

  // Detectar fechas DD/MM/AAAA o DD MMM YYYY
  const slashDates = rawText.match(/\b(\d{2}[\/\-]\d{2}[\/\-]\d{4})\b/g);
  if (slashDates && slashDates.length > 0) {
    // La fecha más antigua suele ser nacimiento; la futura suele ser vencimiento
    const parsedDates = slashDates
      .map((d) => {
        const clean = d.replace(/-/g, "/");
        const [dd, mm, yyyy] = clean.split("/");
        return { str: clean, year: parseInt(yyyy, 10), iso: `${yyyy}-${mm}-${dd}` };
      })
      .filter((d) => d.year > 1920 && d.year < 2060);

    const birth = parsedDates.find((d) => d.year < new Date().getFullYear() - 1);
    const future = parsedDates.find((d) => d.year >= new Date().getFullYear());
    if (birth) {
      result.birthDate = birth.str;
      foundAny = true;
    }
    if (future && result.documentType === "Pasaporte") {
      result.passportExpiryDate = future.iso;
      foundAny = true;
    }
  }

  return foundAny ? result : null;
}

/**
 * Carga una imagen File en un HTMLImageElement para procesarla en Canvas.
 */
function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

function renderImageToCanvas(
  img: HTMLImageElement,
  options?: { rotateDeg?: number; cropBottomRatio?: number; highContrast?: boolean }
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const rotate = options?.rotateDeg || 0;
  const maxDim = 1800;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const w = Math.round(img.width * scale);
  const h = Math.round(img.height * scale);

  if (options?.cropBottomRatio) {
    const cropH = Math.round(h * options.cropBottomRatio);
    const startY = h - cropH;
    canvas.width = w;
    canvas.height = cropH;
    ctx.drawImage(img, 0, startY / scale, img.width, cropH / scale, 0, 0, w, cropH);
  } else if (rotate === 90 || rotate === 270) {
    canvas.width = h;
    canvas.height = w;
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((rotate * Math.PI) / 180);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
  } else if (rotate === 180) {
    canvas.width = w;
    canvas.height = h;
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(Math.PI);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
  } else {
    canvas.width = w;
    canvas.height = h;
    ctx.drawImage(img, 0, 0, w, h);
  }

  if (options?.highContrast) {
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      // Aumentar contraste para mejorar OCR de caracteres OCR-B
      const val = gray > 135 ? 255 : gray < 85 ? 0 : Math.min(255, Math.max(0, (gray - 110) * 2.5 + 128));
      d[i] = val;
      d[i + 1] = val;
      d[i + 2] = val;
    }
    ctx.putImageData(imgData, 0, 0);
  }

  return canvas;
}

async function tryDecodePdf417(img: HTMLImageElement): Promise<ExtractedDocData | null> {
  try {
    const {
      PDF417Reader,
      BinaryBitmap,
      HybridBinarizer,
      RGBLuminanceSource,
      DecodeHintType,
      BarcodeFormat,
    } = await import("@zxing/library");

    const reader = new PDF417Reader();
    const hints = new Map();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.PDF_417]);
    hints.set(DecodeHintType.TRY_HARDER, true);

    for (const deg of [0, 90, 270, 180]) {
      const canvas = renderImageToCanvas(img, { rotateDeg: deg });
      const ctx = canvas.getContext("2d")!;
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const len = canvas.width * canvas.height;
      const luminances = new Uint8ClampedArray(len);
      for (let i = 0; i < len; i++) {
        const offset = i * 4;
        luminances[i] =
          (imageData.data[offset] + 2 * imageData.data[offset + 1] + imageData.data[offset + 2]) >> 2;
      }

      const source = new RGBLuminanceSource(luminances, canvas.width, canvas.height);
      const bitmap = new BinaryBitmap(new HybridBinarizer(source));
      try {
        const result = reader.decode(bitmap, hints);
        const parsed = parseArgentineDniPdf417(result.getText());
        if (parsed) return parsed;
      } catch {
        // Probar siguiente rotación
      }
    }
  } catch (err) {
    console.warn("PDF417 decode warning:", err);
  }
  return null;
}

async function tryTesseractOcr(
  img: HTMLImageElement,
  hint?: string,
  onProgress?: (msg: string) => void
): Promise<ExtractedDocData | null> {
  try {
    const { createWorker } = await import("tesseract.js");
    onProgress?.("Iniciando motor de lectura óptica (OCR)...");
    const worker = await createWorker("eng");

    try {
      // 1. Intentar primero zona inferior (MRZ del Pasaporte o Dorso del DNI) con alto contraste
      onProgress?.("Escaneando zona MRZ del documento...");
      const bottomCanvas = renderImageToCanvas(img, {
        cropBottomRatio: 0.42,
        highContrast: true,
      });
      const bottomRes = await worker.recognize(bottomCanvas);
      const fromBottomMrz = parseMrzFromOcrText(bottomRes.data.text);
      if (fromBottomMrz) {
        return fromBottomMrz;
      }

      // 2. Intentar imagen completa (por si está rotada o sin recorte inferior claro)
      onProgress?.("Analizando documento completo...");
      const fullCanvas = renderImageToCanvas(img, { highContrast: false });
      const fullRes = await worker.recognize(fullCanvas);
      const fromFullMrz = parseMrzFromOcrText(fullRes.data.text);
      if (fromFullMrz) {
        return fromFullMrz;
      }

      // 3. Fallback heurístico sobre texto libre
      return parsePrintedTextFallback(fullRes.data.text, hint);
    } finally {
      await worker.terminate();
    }
  } catch (err) {
    console.warn("Tesseract OCR warning:", err);
    return null;
  }
}

/**
 * Función principal para leer automáticamente un Pasaporte o DNI subido (imagen o PDF).
 */
export async function extractDocumentData(
  file: File,
  categoryHint?: "dni" | "pasaporte" | string,
  onProgress?: (msg: string) => void
): Promise<ExtractionResult> {
  try {
    // 1. Intentar API Vision en servidor (Gemini / OpenAI si hay API key configurada)
    onProgress?.("Analizando documento...");
    const fd = new FormData();
    fd.append("file", file);
    if (categoryHint) fd.append("docHint", categoryHint);

    const token = typeof window !== "undefined" ? localStorage.getItem("operaciones_token") : null;
    const headers: Record<string, string> = {};
    if (token) headers["Authorization"] = `Bearer ${token}`;

    try {
      const apiRes = await fetch("/api/operaciones/ocr", {
        method: "POST",
        headers,
        credentials: "include",
        body: fd,
      });

      if (apiRes.ok) {
        const json = await apiRes.json();
        if (json.available && json.data) {
          const d = json.data;
          return {
            ok: true,
            sourceLabel: "IA Vision (Lectura Automática)",
            data: {
              documentType: d.documentType || (categoryHint === "dni" ? "DNI" : "Pasaporte"),
              lastName: (d.lastName || "").toUpperCase(),
              firstName: (d.firstName || "").toUpperCase(),
              documentNumber: (d.documentNumber || "").replace(/\./g, ""),
              passportNumber: (d.passportNumber || "").toUpperCase(),
              birthDate: d.birthDate || "",
              passportIssueDate: normalizeDdMmYyyyToIso(d.passportIssueDate) || d.passportIssueDate || "",
              passportExpiryDate: normalizeDdMmYyyyToIso(d.passportExpiryDate) || d.passportExpiryDate || "",
              gender: d.gender === "F" ? "F" : d.gender === "X" ? "X" : "M",
              nationality: d.nationality || "Argentina",
              source: "ai_vision",
            },
          };
        }
      }
    } catch {
      // Continuar con lectura local en navegador
    }

    // 2. Si es imagen, ejecutar lectura local en navegador (cero costo, sin API key)
    if (file.type.startsWith("image/")) {
      const img = await loadImageFromFile(file);

      // 2a. Código de barras PDF417 del DNI Argentino
      onProgress?.("Buscando código de barras PDF417 / MRZ...");
      const pdf417Data = await tryDecodePdf417(img);
      if (pdf417Data) {
        return {
          ok: true,
          data: pdf417Data,
          sourceLabel: "Código PDF417 de DNI Argentino",
        };
      }

      // 2b. Tesseract OCR + MRZ (Pasaportes & Dorso de DNI)
      const ocrData = await tryTesseractOcr(img, categoryHint, onProgress);
      if (ocrData) {
        return {
          ok: true,
          data: ocrData,
          sourceLabel:
            ocrData.source === "mrz_ocr"
              ? "Zona MRZ del Documento (OCR)"
              : "Lectura de Texto del Documento (OCR)",
        };
      }

      return {
        ok: false,
        data: null,
        message:
          "El archivo se subió a la nube, pero no se pudo leer automáticamente la zona MRZ o código PDF417 (probá con una foto más nítida o sin reflejos).",
      };
    }

    return {
      ok: false,
      data: null,
      message:
        "Archivo PDF guardado en la nube. Para autocompletar desde PDF sin foto, subí una imagen del pasaporte/DNI o configurá una GEMINI_API_KEY.",
    };
  } catch (err: any) {
    return {
      ok: false,
      data: null,
      message: err?.message || "No se pudo leer el documento.",
    };
  }
}
