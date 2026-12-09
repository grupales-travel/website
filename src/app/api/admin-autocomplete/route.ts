import { NextRequest, NextResponse } from "next/server";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { extractText } from "unpdf";
import { requireAuth } from "@/lib/auth";
import { r2 } from "@/lib/r2";

export const dynamic = "force-dynamic";

const BUCKET = process.env.R2_BUCKET || "grupales-travel";

const AUTOCOMPLETE_PROMPT = `Eres un experto en producto turístico de Grupales Travel (agencia argentina de salidas grupales acompañadas).
Analizá el PDF de itinerario adjunto y devolvé ÚNICAMENTE un objeto JSON válido con estas claves exactas:
{
  "title": "Nombre comercial del circuito + año (ej: ITALIA & SICILIA 2027)",
  "region": "europa" | "america" | "asia" | "africa-mo" | "oceania",
  "description": "Resumen atractivo en español de 2 a 3 oraciones destacando los puntos imperdibles del viaje.",
  "year": 2027,
  "countries": 2,
  "cities": 6,
  "days": 15,
  "departure_date": "DD Mes YYYY (ej: 20 May 2027)",
  "return_date": "DD Mes YYYY (ej: 04 Jun 2027)",
  "includes": ["Aéreos internacionales", "Alojamiento con desayuno", "Traslados", "Coordinador permanente"]
}

Reglas:
- "departure_date" y "return_date" deben usar abreviaturas de mes en español de 3 letras: Ene, Feb, Mar, Abr, May, Jun, Jul, Ago, Sep, Oct, Nov, Dic.
- "region" solo puede ser uno de esos 5 valores exactos.
- "includes" debe ser un array de strings cortos y claros.`;

const MONTHS_SHORT_ES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

const MONTH_NAME_TO_NUM: Record<string, number> = {
  ene: 1, enero: 1,
  feb: 2, febrero: 2,
  mar: 3, marzo: 3,
  abr: 4, abril: 4,
  may: 5, mayo: 5,
  jun: 6, junio: 6,
  jul: 7, julio: 7,
  ago: 8, agosto: 8,
  sep: 9, sept: 9, septiembre: 9, setiembre: 9,
  oct: 10, octubre: 10,
  nov: 11, noviembre: 11,
  dic: 12, diciembre: 12,
};

function cleanJsonResponse(text: string): Record<string, any> | null {
  try {
    const clean = text.replace(/```json\n?|\n?```/gi, "").trim();
    const match = clean.match(/\{[\s\S]*\}/);
    if (!match) return null;
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
}

type RegionCode = "europa" | "america" | "asia" | "africa-mo" | "oceania";

const REGION_KEYWORDS: Record<RegionCode, string[]> = {
  europa: [
    "españa", "portugal", "italia", "francia", "inglaterra", "reino unido", "alemania",
    "austria", "suiza", "grecia", "república checa", "hungría", "polonia", "croacia",
    "países bajos", "holanda", "bélgica", "irlanda", "escocia", "ibérica", "europea",
    "europa", "madrid", "barcelona", "lisboa", "oporto", "sevilla", "granada", "valencia",
    "salamanca", "segovia", "ávila", "fátima", "mérida", "santiago de compostela",
    "roma", "venecia", "florencia", "milán", "sicilia", "nápoles", "parís", "londres",
    "viena", "praga", "budapest", "atenas", "mykonos", "santorini", "amsterdam", "toledo",
  ],
  america: [
    "calafate", "ushuaia", "glaciar", "perito moreno", "bariloche", "patagonia",
    "perú", "cusco", "machu picchu", "costa rica", "san josé", "méxico", "cancún",
    "playa del carmen", "riviera maya", "nueva york", "new york", "miami", "orlando",
    "estados unidos", "brasil", "río de janeiro", "colombia", "cartagena", "cuba",
    "panamá", "canadá", "cataratas", "iguazú", "salta", "jujuy", "mendoza",
  ],
  asia: [
    "tailandia", "bangkok", "phuket", "chiang mai", "krabi", "japón", "tokio", "kioto",
    "vietnam", "hanói", "india", "delhi", "agra", "jaipur", "china", "pekín", "shanghái",
    "bali", "indonesia", "camboya", "singapur", "corea", "seúl", "malasia",
  ],
  "africa-mo": [
    "egipto", "el cairo", "cairo", "lúxor", "aswán", "hurghada", "hurgada", "mar rojo",
    "turquía", "estambul", "capadocia", "efeso", "pamukkale", "dubái", "dubai",
    "abu dhabi", "emiratos", "marruecos", "marrakech", "casablanca", "fez",
    "sudáfrica", "ciudad del cabo", "kruger", "johannesburgo", "kenia", "tanzania",
    "jordania", "petra", "israel", "jerusalén",
  ],
  oceania: [
    "australia", "sídney", "sidney", "melbourne", "nueva zelanda", "auckland", "queenstown",
  ],
};

function countWordHits(lowerText: string, keyword: string): number {
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`(?<![a-záéíóúñ])${escaped}(?![a-záéíóúñ])`, "gi");
  const matches = lowerText.match(regex);
  return matches ? Math.min(matches.length, 3) : 0; // cap por keyword para evitar sesgo
}

function detectRegion(text: string): RegionCode {
  // Analizar principalmente las primeras 5000 letras (portada, mapa, intro, vuelos e inicio de itinerario)
  const sample = text.slice(0, 6000).toLowerCase();
  const scores: Record<RegionCode, number> = {
    europa: 0,
    america: 0,
    asia: 0,
    "africa-mo": 0,
    oceania: 0,
  };

  for (const [region, words] of Object.entries(REGION_KEYWORDS) as [RegionCode, string[]][]) {
    let score = 0;
    for (const w of words) {
      const hits = countWordHits(sample, w);
      if (hits > 0) {
        score += 1 + hits * 0.5;
      }
    }
    scores[region] = score;
  }

  let bestRegion: RegionCode = "europa";
  let bestScore = -1;
  for (const [region, score] of Object.entries(scores) as [RegionCode, number][]) {
    if (score > bestScore) {
      bestScore = score;
      bestRegion = region;
    }
  }
  return bestRegion;
}

function formatDateMatch(dayStr: string, monthStr: string, yearNum: number): string {
  const day = Number(dayStr);
  const monthNum = MONTH_NAME_TO_NUM[monthStr.toLowerCase()];
  if (day >= 1 && day <= 31 && monthNum) {
    return `${day} ${MONTHS_SHORT_ES[monthNum - 1]} ${yearNum}`;
  }
  return "";
}

function extractTitle(lines: string[], filePath: string, year: number): string {
  // 1. Buscar línea exacta tipo "GIRA IBÉRICA 2027" o "ITALIA & SICILIA 2027" (mayúsculas + año, sin palabras de tarifas/legales)
  const badTitleWords = /(salida grupal|precio|tarifa|suplemento|condiciones|cancelaci[oó]n|total de d[ií]as|ezeiza|arribo|salida desde|itinerario|paquete plus|hoteles)/i;
  const titledWithYear = lines.find(
    (l) =>
      l.length >= 6 &&
      l.length <= 55 &&
      /\b202[6-9]\b/.test(l) &&
      !badTitleWords.test(l) &&
      /[A-ZÁÉÍÓÚÑ]{3,}/.test(l) &&
      l === l.toUpperCase()
  );
  if (titledWithYear) return titledWithYear;

  // 2. Buscar frase "La Gira Ibérica propone..." o "Un viaje por..."
  const introTitleMatch = lines.join(" ").match(/\bLa\s+([A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+){1,3})\s+propone\b/);
  if (introTitleMatch) {
    return `${introTitleMatch[1].toUpperCase()} ${year}`;
  }

  // 3. Derivar del nombre de archivo si no es genérico ("upload-...")
  const fileBase = filePath.split("/").pop()?.replace(/\.\w+$/, "") || "";
  if (fileBase && !/^upload-/i.test(fileBase)) {
    const cleanFileTitle = fileBase
      .replace(/-\d{10,}$/g, "")
      .replace(/[-_]+/g, " ")
      .trim()
      .toUpperCase();
    if (cleanFileTitle) {
      return /\b202[5-9]\b/.test(cleanFileTitle) ? cleanFileTitle : `${cleanFileTitle} ${year}`;
    }
  }

  return `SALIDA GRUPAL ${year}`;
}

function detectCountriesCount(text: string): number {
  const explicit = text.match(/(\d{1,2})\s*pa[ií]ses?\b/i);
  if (explicit) return Math.min(15, Math.max(1, Number(explicit[1])));

  // Eliminar menciones de origen/regreso a Argentina ("desde Argentina", "hacia Argentina", "Ezeiza")
  const cleaned = text
    .slice(0, 6000)
    .replace(/(?:desde|hacia|a)\s+argentina/gi, "")
    .toLowerCase();

  const knownCountries = [
    "españa", "portugal", "italia", "francia", "inglaterra", "reino unido", "alemania",
    "austria", "suiza", "grecia", "república checa", "hungría", "polonia", "croacia",
    "países bajos", "bélgica", "irlanda", "turquía", "egipto", "dubái", "emiratos árabes",
    "marruecos", "sudáfrica", "jordania", "israel", "kenia", "tanzania",
    "tailandia", "japón", "vietnam", "india", "china", "indonesia", "camboya", "singapur",
    "perú", "costa rica", "méxico", "estados unidos", "brasil", "colombia", "cuba", "canadá",
    "australia", "nueva zelanda",
  ];

  let count = 0;
  for (const c of knownCountries) {
    if (countWordHits(cleaned, c) > 0) count++;
  }
  return Math.max(1, Math.min(15, count || 1));
}

function detectCitiesCount(text: string, lines: string[]): number | null {
  const explicit = text.match(/(\d{1,2})\s*ciudades?\b/i);
  if (explicit) return Math.min(25, Math.max(1, Number(explicit[1])));

  // Buscar franja de ciudades separadas por "·" (ej: "MADRID · SEGOVIA · ÁVILA · ...")
  const dotLines = lines.filter((l) => (l.match(/·/g) || []).length >= 2 && !/pa[ií]s|d[ií]as|ezeiza|vuelos/i.test(l));
  if (dotLines.length > 0) {
    const citySet = new Set<string>();
    for (const dl of dotLines.slice(0, 3)) {
      dl.split(/[·&]/).forEach((part) => {
        const clean = part.trim().toUpperCase();
        if (clean.length >= 3 && clean.length <= 30 && !/SALIDA|VIAJE|MAPA/i.test(clean)) {
          citySet.add(clean);
        }
      });
    }
    if (citySet.size >= 2) return Math.min(25, citySet.size);
  }
  return null;
}

function extractCleanDescription(normalized: string, title: string, days: number): string {
  // Reconstruir párrafos uniendo líneas continuas (cuando la línea anterior no termina en punto)
  const rawLines = normalized.split("\n").map((l) => l.replace(/\s+/g, " ").trim());
  const paragraphs: string[] = [];
  let current = "";

  for (const line of rawLines) {
    if (!line) {
      if (current) {
        paragraphs.push(current.trim());
        current = "";
      }
      continue;
    }
    if (!current) {
      current = line;
    } else if (/[.!?]$/.test(current) || /^[A-ZÁÉÍÓÚÑ0-9\s·•\-]{3,35}$/.test(line)) {
      paragraphs.push(current.trim());
      current = line;
    } else {
      current += " " + line;
    }
  }
  if (current) paragraphs.push(current.trim());

  const validParagraphs = paragraphs.filter(
    (p) =>
      p.length >= 90 &&
      p.length <= 900 &&
      /[a-záéíóúñ]{4,}/.test(p) &&
      !/(condiciones|cancelaci[oó]n|tarifa|preventa|vuelos publicados|pasaporte|early check|maleteros|seña|dep[oó]sito|www\.|grupalestravel)/i.test(p)
  );

  if (validParagraphs.length > 0) {
    // Tomar el párrafo introductorio más rico (primer párrafo descriptivo largo) y recortar a 2-3 oraciones completas
    const best = validParagraphs[0];
    const sentences = best.match(/[^.!?]+[.!?]+/g) || [best];
    let result = "";
    for (const s of sentences) {
      if ((result + " " + s).trim().length <= 420) {
        result = (result + " " + s).trim();
      } else {
        break;
      }
    }
    return result || best.slice(0, 380).trim();
  }

  return `Salida grupal acompañada ${title}. Programa de ${days} días con coordinación permanente y servicios seleccionados.`;
}

function parseItineraryFromText(rawText: string, filePath: string) {
  const normalized = rawText.replace(/\r/g, "\n");
  const lines = normalized
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l.length > 1);

  // 1. Año
  const yearMatch = (normalized + " " + filePath).match(/\b(202[6-9]|2030)\b/);
  const year = yearMatch ? Number(yearMatch[1]) : 2027;

  // 2. Título
  const title = extractTitle(lines, filePath, year);

  // 3. Región (por puntaje ponderado de países y ciudades)
  const region = detectRegion(`${title}\n${normalized}`);

  // 4. Días ("Total de días: 17" o "17 días" o máximo "DÍA XX")
  let days = 10;
  const totalDaysMatch = normalized.match(/total\s+de\s+d[ií]as\s*:?\s*(\d{1,2})/i);
  const daysExplicit = totalDaysMatch || normalized.match(/(\d{1,2})\s*d[ií]as\b/i);
  if (daysExplicit) {
    days = Math.min(35, Math.max(2, Number(daysExplicit[1])));
  } else {
    const dayMarkers = normalized.match(/\bd[ií]a\s+0?(\d{1,2})\b/gi);
    if (dayMarkers && dayMarkers.length > 0) {
      const nums = dayMarkers.map((m) => Number(m.replace(/\D/g, ""))).filter((n) => n > 0 && n <= 40);
      if (nums.length > 0) days = Math.max(...nums);
    }
  }

  // 5. Países y ciudades
  const countries = detectCountriesCount(`${title}\n${normalized}`);
  const cities = detectCitiesCount(normalized, lines);

  // 6. Fechas de salida y regreso: priorizar etiquetas explícitas ("Salida desde Ezeiza:", "Arribo a Ezeiza:", "Regreso:")
  let departure_date = "";
  let return_date = "";

  const datePattern = "(\\d{1,2})\\s*(?:de\\s+)?(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)(?:\\s*(?:de\\s+)?(202[6-9]))?";
  const depLabeled = normalized.match(
    new RegExp(`(?:salida\\s*(?:desde\\s*[a-z]+|grupal)?|fecha\\s*de\\s*salida)\\s*:?\\s*${datePattern}`, "i")
  );
  if (depLabeled) {
    departure_date = formatDateMatch(depLabeled[1], depLabeled[2], depLabeled[3] ? Number(depLabeled[3]) : year);
  }

  const retLabeled = normalized.match(
    new RegExp(`(?:arribo\\s*(?:a\\s*[a-z]+)?|regreso|vuelta|fecha\\s*de\\s*regreso)\\s*:?\\s*${datePattern}`, "i")
  );
  if (retLabeled) {
    return_date = formatDateMatch(retLabeled[1], retLabeled[2], retLabeled[3] ? Number(retLabeled[3]) : year);
  }

  // Fallback a bloques de vuelos ("12 SEP IBERIA ... EZEIZA", "28 SEP IBERIA ... EZEIZA") o fechas generales
  if (!departure_date || !return_date) {
    const foundDates: string[] = [];
    const generalRegex = new RegExp(`\\b${datePattern}\\b`, "gi");
    let m: RegExpExecArray | null;
    while ((m = generalRegex.exec(normalized)) !== null && foundDates.length < 20) {
      const formatted = formatDateMatch(m[1], m[2], m[3] ? Number(m[3]) : year);
      if (formatted && !foundDates.includes(formatted)) {
        foundDates.push(formatted);
      }
    }
    if (!departure_date && foundDates.length > 0) departure_date = foundDates[0];
    if (!return_date && foundDates.length > 1) return_date = foundDates[foundDates.length - 1];
  }

  // 7. Servicios incluidos (NUESTRO PRECIO INCLUYE / EL PROGRAMA INCLUYE / INCLUYE)
  const includes: string[] = [];
  const incluyeMatch = normalized.match(
    /(?:nuestro\s+precio\s+incluye|el\s+programa\s+incluye|servicios\s+incluidos)\s*:?\s*([\s\S]{20,2000}?)(?:mejora\s+tu\s+experiencia|precio\s+no\s+incluye|no\s+incluye|tarifa\s+por|hoteles\s+previstos|$)/i
  );
  if (incluyeMatch) {
    const rawItems = incluyeMatch[1]
      .split(/\n|[•●▪✔✓]/)
      .map((s) => s.replace(/\s+/g, " ").replace(/^[•\-–\s]+/, "").trim())
      .filter((s) => s.length >= 6 && s.length <= 140);
    for (const item of rawItems) {
      if (!includes.includes(item) && includes.length < 12) {
        includes.push(item.replace(/\.$/, ""));
      }
    }
  }

  // 8. Descripción completa
  const description = extractCleanDescription(normalized, title, days);

  return {
    title,
    region,
    description,
    year,
    countries,
    cities,
    days,
    departure_date,
    return_date,
    includes,
  };
}

export async function POST(req: NextRequest) {
  const authError = await requireAuth();
  if (authError) return authError;

  try {
    const {
      itineraryPath,
      pdfUrl,
      extractedText: clientOcrText,
      pageImages,
    } = await req.json();
    const rawPath = String(itineraryPath || "").trim();
    const rawUrl = String(pdfUrl || "").trim();
    const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;

    if (!rawPath && !rawUrl && !clientOcrText && !Array.isArray(pageImages)) {
      return NextResponse.json(
        { error: "Subí primero el PDF del itinerario para poder autocompletar." },
        { status: 400 }
      );
    }

    // 0A. Si el cliente envió imágenes JPEG livianas de las páginas clave y hay GEMINI_API_KEY, usar Gemini Vision
    if (Array.isArray(pageImages) && pageImages.length > 0) {
      if (!geminiKey) {
        return NextResponse.json({
          ok: false,
          needsLocalOcr: true,
          reason: "no_gemini_key",
        });
      }

      try {
        const imageParts = pageImages
          .slice(0, 6)
          .map((dataUrl: string) => {
            const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
            return {
              inlineData: {
                mimeType: "image/jpeg",
                data: base64,
              },
            };
          });

        const gemRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [
                {
                  parts: [{ text: AUTOCOMPLETE_PROMPT }, ...imageParts],
                },
              ],
              generationConfig: {
                temperature: 0.2,
                responseMimeType: "application/json",
              },
            }),
          }
        );

        if (gemRes.ok) {
          const gemJson = await gemRes.json();
          const text = gemJson?.candidates?.[0]?.content?.parts?.[0]?.text || "";
          const parsed = cleanJsonResponse(text);
          if (parsed) {
            return NextResponse.json({ ok: true, source: "gemini_vision", data: parsed });
          }
        }

        const errBody = await gemRes.text().catch(() => "");
        console.warn("Gemini Vision error:", gemRes.status, errBody.slice(0, 300));
        return NextResponse.json({
          ok: false,
          needsLocalOcr: true,
          geminiError: `Gemini respondió ${gemRes.status}. Verificá que GEMINI_API_KEY sea una clave válida de aistudio.google.com/apikey (empieza con AIza...).`,
        });
      } catch (err: any) {
        console.warn("Gemini Vision exception:", err);
        return NextResponse.json({
          ok: false,
          needsLocalOcr: true,
          geminiError: err?.message || "Error conectando con Gemini Vision.",
        });
      }
    }

    // 0B. Si el cliente ya realizó OCR local sobre un PDF escaneado, parsear ese texto directamente
    if (clientOcrText && typeof clientOcrText === "string" && clientOcrText.trim().length >= 15) {
      const parsedData = parseItineraryFromText(clientOcrText, rawPath || rawUrl);
      return NextResponse.json({
        ok: true,
        source: "pdf_ocr",
        data: parsedData,
      });
    }

    // 1. Intentar webhook n8n si está disponible (timeout corto de 4s para no colgar)
    const targetUrl =
      rawUrl ||
      (rawPath.startsWith("http") ? rawPath : `${process.env.NEXT_PUBLIC_R2_PUBLIC_URL}/${rawPath}`);

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);
      const n8nRes = await fetch("https://n8n.grupalestravel.com.ar/webhook/relleno_de_pagina_web", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pdfUrl: targetUrl }),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (n8nRes.ok) {
        let rawData = await n8nRes.json();
        if (Array.isArray(rawData) && rawData[0]?.output?.[0]?.content?.[0]?.text) {
          rawData = rawData[0].output[0].content[0].text;
        } else if (Array.isArray(rawData)) {
          rawData = rawData[0];
        } else if (rawData?.text && typeof rawData.text === "object") {
          rawData = rawData.text;
        } else if (rawData?.content?.[0]?.text) {
          rawData = rawData.content[0].text;
        }
        if (typeof rawData === "string") {
          const parsed = cleanJsonResponse(rawData);
          if (parsed) rawData = parsed;
        }
        if (rawData && typeof rawData === "object" && (rawData.title || rawData.description)) {
          return NextResponse.json({ ok: true, source: "n8n", data: rawData });
        }
      }
    } catch {
      // n8n offline o lento -> continuar con lectura directa del PDF en servidor
    }

    // 2. Obtener los bytes del PDF (desde R2 directo si es ruta interna, o fetch si es URL externa)
    let pdfBuffer: Buffer | null = null;
    const r2Key = rawPath
      ? rawPath.replace(/^https?:\/\/[^/]+\//, "").replace(/^\/r2-media\//, "")
      : targetUrl.includes("r2.dev/")
      ? targetUrl.split("r2.dev/")[1]
      : "";

    if (r2Key) {
      try {
        const obj = await r2.send(new GetObjectCommand({ Bucket: BUCKET, Key: r2Key }));
        if (obj.Body) {
          const bytes = await obj.Body.transformToByteArray();
          pdfBuffer = Buffer.from(bytes);
        }
      } catch (err) {
        console.warn("No se pudo leer PDF directo de R2, intentando fetch HTTP:", err);
      }
    }

    if (!pdfBuffer && targetUrl) {
      const pdfRes = await fetch(targetUrl);
      if (pdfRes.ok) {
        pdfBuffer = Buffer.from(await pdfRes.arrayBuffer());
      }
    }

    if (!pdfBuffer) {
      return NextResponse.json(
        { error: "No se pudo descargar el PDF del itinerario para analizarlo." },
        { status: 404 }
      );
    }

    // 3. Extraer texto seleccionable primero con unpdf (muy rápido y funciona en PDFs digitales de cualquier tamaño)
    let extractedText = "";
    try {
      const resText = await extractText(new Uint8Array(pdfBuffer), { mergePages: true });
      extractedText = resText.text || "";
    } catch (err) {
      console.warn("unpdf extractText warning:", err);
    }

    // 4. Si hay texto seleccionable, usar Gemini sobre el texto (ultra liviano) o el parser nativo
    if (extractedText && extractedText.trim().length >= 15) {
      if (geminiKey) {
        try {
          const gemRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                contents: [
                  {
                    parts: [
                      {
                        text: `${AUTOCOMPLETE_PROMPT}\n\nTEXTO DEL ITINERARIO:\n${extractedText.slice(0, 24000)}`,
                      },
                    ],
                  },
                ],
                generationConfig: {
                  temperature: 0.2,
                  responseMimeType: "application/json",
                },
              }),
            }
          );

          if (gemRes.ok) {
            const gemJson = await gemRes.json();
            const text = gemJson?.candidates?.[0]?.content?.parts?.[0]?.text || "";
            const parsed = cleanJsonResponse(text);
            if (parsed) {
              return NextResponse.json({ ok: true, source: "gemini_text", data: parsed });
            }
          }
        } catch (err) {
          console.warn("Gemini text fallback:", err);
        }
      }

      const parsedData = parseItineraryFromText(extractedText, rawPath || targetUrl);
      return NextResponse.json({
        ok: true,
        source: "pdf_parser",
        data: parsedData,
      });
    }

    // 5. PDF escaneado / sin texto seleccionable:
    // Si pesa <= 8MB y hay Gemini, enviarlo directo; si pesa > 8MB (como brochures Canva de 15-25MB), pedir al navegador que envíe páginas en JPEG liviano
    if (geminiKey && pdfBuffer.length <= 8 * 1024 * 1024) {
      try {
        const gemRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    { text: AUTOCOMPLETE_PROMPT },
                    {
                      inlineData: {
                        mimeType: "application/pdf",
                        data: pdfBuffer.toString("base64"),
                      },
                    },
                  ],
                },
              ],
              generationConfig: {
                temperature: 0.2,
                responseMimeType: "application/json",
              },
            }),
          }
        );

        if (gemRes.ok) {
          const gemJson = await gemRes.json();
          const text = gemJson?.candidates?.[0]?.content?.parts?.[0]?.text || "";
          const parsed = cleanJsonResponse(text);
          if (parsed) {
            return NextResponse.json({ ok: true, source: "gemini_pdf", data: parsed });
          }
        }
      } catch (err) {
        console.warn("Gemini direct PDF fallback:", err);
      }
    }

    return NextResponse.json({
      ok: false,
      needsOcr: true,
      hasGeminiKey: Boolean(geminiKey),
      reason: "scanned_pdf",
    });
  } catch (err: any) {
    console.error("Error en /api/admin-autocomplete:", err);
    return NextResponse.json(
      { error: err?.message || "Error al procesar el PDF del itinerario." },
      { status: 500 }
    );
  }
}
