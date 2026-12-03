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

function detectRegion(text: string): "europa" | "america" | "asia" | "africa-mo" | "oceania" {
  const lower = text.toLowerCase();
  if (/(tailandia|bangkok|phuket|jap[oó]n|tokio|kioto|vietnam|india|china|bali|camboya|singapur|corea)/.test(lower)) {
    return "asia";
  }
  if (/(egipto|cairo|l[uú]xor|hurghada|hurgada|turqu[ií]a|estambul|capadocia|dub[aá]i|emiratos|marruecos|sud[aá]frica|ciudad del cabo|kruger|kenia|tanzania|jordania|petra|israel)/.test(lower)) {
    return "africa-mo";
  }
  if (/(australia|s[ií]dney|melbourne|nueva zelanda|auckland|queenstown)/.test(lower)) {
    return "oceania";
  }
  if (/(calafate|ushuaia|glaciar|perito moreno|bariloche|patagonia|per[uú]|cusco|machu picchu|lima|costa rica|san jos[eé]|m[eé]xico|canc[uú]n|playa del carmen|riviera maya|nueva york|new york|miami|estados unidos|brasil|r[ií]o|colombia|cartagena|cuba|panam[aá]|canad[aá])/.test(lower)) {
    return "america";
  }
  return "europa";
}

function parseItineraryFromText(rawText: string, filePath: string) {
  const normalized = rawText.replace(/\r/g, "\n");
  const lines = normalized
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l.length > 2);

  // 1. Año
  const yearMatch = (normalized + " " + filePath).match(/\b(202[6-9]|2030)\b/);
  const year = yearMatch ? Number(yearMatch[1]) : 2027;

  // 2. Título: buscar línea destacada o derivar del nombre de archivo
  const fileBase = filePath.split("/").pop()?.replace(/\.\w+$/, "") || "";
  const cleanFileTitle = fileBase
    .replace(/-\d{10,}$/g, "")
    .replace(/[-_]+/g, " ")
    .trim()
    .toUpperCase();

  const headingCandidate = lines.find(
    (l) =>
      l.length >= 6 &&
      l.length <= 55 &&
      !/(grupales travel|legajo|itinerario|p[aá]gina|www\.|http|@|tel[eé]fono)/i.test(l) &&
      /[a-záéíóúñ]{3,}/i.test(l)
  );
  let title = headingCandidate && headingCandidate.length <= 45
    ? headingCandidate.toUpperCase()
    : cleanFileTitle || `SALIDA GRUPAL ${year}`;
  if (!/\b202[5-9]\b/.test(title)) {
    title = `${title} ${year}`;
  }

  // 3. Región
  const region = detectRegion(`${title} ${normalized.slice(0, 4000)}`);

  // 4. Días
  let days = 10;
  const daysExplicit = normalized.match(/(\d{1,2})\s*d[ií]as\b/i);
  if (daysExplicit) {
    days = Math.min(35, Math.max(2, Number(daysExplicit[1])));
  } else {
    const dayMarkers = normalized.match(/\bd[ií]a\s+(\d{1,2})\b/gi);
    if (dayMarkers && dayMarkers.length > 0) {
      const nums = dayMarkers.map((m) => Number(m.replace(/\D/g, ""))).filter((n) => n > 0 && n <= 40);
      if (nums.length > 0) days = Math.max(...nums);
    }
  }

  // 5. Países y ciudades explícitos si aparecen
  const countriesMatch = normalized.match(/(\d{1,2})\s*pa[ií]ses?\b/i);
  const countries = countriesMatch ? Math.min(15, Math.max(1, Number(countriesMatch[1]))) : 1;

  const citiesMatch = normalized.match(/(\d{1,2})\s*ciudades?\b/i);
  const cities = citiesMatch ? Math.min(25, Math.max(1, Number(citiesMatch[1]))) : null;

  // 6. Fechas de salida y regreso ("24 de Enero de 2027", "24 Ene 2027", "24/01/2027")
  const foundDates: string[] = [];
  const textDateRegex = /\b(\d{1,2})\s*(?:de\s+)?(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)(?:\s*(?:de\s+)?(202[6-9]))?\b/gi;
  let m: RegExpExecArray | null;
  while ((m = textDateRegex.exec(normalized)) !== null && foundDates.length < 4) {
    const day = Number(m[1]);
    const monthNum = MONTH_NAME_TO_NUM[m[2].toLowerCase()];
    const y = m[3] ? Number(m[3]) : year;
    if (day >= 1 && day <= 31 && monthNum) {
      const formatted = `${day} ${MONTHS_SHORT_ES[monthNum - 1]} ${y}`;
      if (!foundDates.includes(formatted)) foundDates.push(formatted);
    }
  }

  if (foundDates.length === 0) {
    const slashRegex = /\b(\d{1,2})[\/\-](\d{1,2})[\/\-](202[6-9])\b/g;
    while ((m = slashRegex.exec(normalized)) !== null && foundDates.length < 4) {
      const day = Number(m[1]);
      const monthNum = Number(m[2]);
      const y = Number(m[3]);
      if (day >= 1 && day <= 31 && monthNum >= 1 && monthNum <= 12) {
        const formatted = `${day} ${MONTHS_SHORT_ES[monthNum - 1]} ${y}`;
        if (!foundDates.includes(formatted)) foundDates.push(formatted);
      }
    }
  }

  const departure_date = foundDates[0] || "";
  const return_date = foundDates[1] || "";

  // 7. Servicios incluidos (buscar sección INCLUYE)
  const includes: string[] = [];
  const incluyeMatch = normalized.match(/(?:el programa incluye|servicios incluidos|incluye)\s*:?\s*([\s\S]{20,1200}?)(?:no incluye|tarifas|itinerario|d[ií]a\s*1|$)/i);
  if (incluyeMatch) {
    const rawBullets = incluyeMatch[1]
      .split(/\n|[•●▪✔✓\-–]/)
      .map((s) => s.replace(/\s+/g, " ").trim())
      .filter((s) => s.length >= 6 && s.length <= 120);
    for (const b of rawBullets) {
      if (!includes.includes(b) && includes.length < 10) {
        includes.push(b);
      }
    }
  }

  // 8. Descripción resumida
  const descCandidates = lines.filter(
    (l) =>
      l.length >= 65 &&
      l.length <= 320 &&
      !/(itinerario sujeto|tarifa sujeta|impuestos|percepci[oó]n|condiciones generales|seña|dep[oó]sito)/i.test(l)
  );
  const description =
    descCandidates.slice(0, 2).join(" ") ||
    `Salida grupal acompañada ${title}. Programa de ${days} días con coordinación permanente y servicios seleccionados.`;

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
    const { itineraryPath, pdfUrl } = await req.json();
    const rawPath = String(itineraryPath || "").trim();
    const rawUrl = String(pdfUrl || "").trim();

    if (!rawPath && !rawUrl) {
      return NextResponse.json(
        { error: "Subí primero el PDF del itinerario para poder autocompletar." },
        { status: 400 }
      );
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

    // 3. Si existe GEMINI_API_KEY / GOOGLE_API_KEY, usar Gemini Vision / PDF nativo
    const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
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
            return NextResponse.json({ ok: true, source: "gemini", data: parsed });
          }
        }
      } catch (err) {
        console.warn("Gemini autocomplete fallback:", err);
      }
    }

    // 4. Parser nativo sin API Key usando unpdf
    const { text: extractedText } = await extractText(new Uint8Array(pdfBuffer), {
      mergePages: true,
    });

    if (!extractedText || extractedText.trim().length < 15) {
      return NextResponse.json(
        {
          error:
            "El PDF parece ser una imagen escaneada sin texto seleccionable (y n8n está desconectado). Cargá los datos manualmente o configurá GEMINI_API_KEY en Vercel.",
        },
        { status: 422 }
      );
    }

    const parsedData = parseItineraryFromText(extractedText, rawPath || targetUrl);
    return NextResponse.json({
      ok: true,
      source: "pdf_parser",
      data: parsedData,
    });
  } catch (err: any) {
    console.error("Error en /api/admin-autocomplete:", err);
    return NextResponse.json(
      { error: err?.message || "Error al procesar el PDF del itinerario." },
      { status: 500 }
    );
  }
}
