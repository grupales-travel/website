import { NextRequest, NextResponse } from "next/server";
import { getOperationsSessionUser } from "@/lib/operationsAuth";

export const dynamic = "force-dynamic";

const EXTRACTION_PROMPT = `Eres un experto en lectura de documentos de viaje (Pasaportes de cualquier país y DNI / Cédulas de Argentina y Mercosur).
Analizá la imagen o PDF adjunto y extraé los datos exactos tal como figuran en el documento para emisión de pasajes aéreos IATA y reservas hoteleras.

Devolvé ÚNICAMENTE un objeto JSON válido con estas claves exactas (usá "" si algún dato no aparece o no es legible):
{
  "documentType": "Pasaporte" | "DNI" | "Cedula",
  "lastName": "APELLIDOS EN MAYUSCULAS SIN TILDES SI ESTA EN MRZ O TAL CUAL DOCUMENTO",
  "firstName": "NOMBRES EN MAYUSCULAS",
  "documentNumber": "Numero de DNI sin puntos (ej: 35123456) si es DNI o si figura en pasaporte argentino como Numero Personal",
  "passportNumber": "Numero de Pasaporte en mayusculas sin espacios (ej: AAB123456), vacio si es solo DNI",
  "birthDate": "DD/MM/AAAA",
  "passportIssueDate": "YYYY-MM-DD",
  "passportExpiryDate": "YYYY-MM-DD",
  "gender": "M" | "F" | "X",
  "nationality": "Nacionalidad en español (ej: Argentina, Española, Italiana, Uruguaya, Chilena)"
}

Reglas importantes:
1. Si es Pasaporte argentino, el campo MRZ (última línea) suele incluir el DNI sin puntos: extraelo en "documentNumber" además de "passportNumber".
2. Verificá las fechas con la zona MRZ inferior para no confundir mes y día.
3. Devolvé "birthDate" siempre en formato DD/MM/AAAA (ej: 15/06/1985).
4. Devolvé "passportIssueDate" y "passportExpiryDate" siempre en formato YYYY-MM-DD (ej: 2029-10-20).`;

function cleanJsonResponse(text: string): Record<string, any> | null {
  try {
    const trimmed = text.trim();
    const jsonMatch = trimmed.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;
    return JSON.parse(jsonMatch[0]);
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getOperationsSessionUser(req);
    if (!user) {
      return NextResponse.json(
        { error: "No autorizado. Inicie sesión en el Portal Operativo." },
        { status: 401 }
      );
    }

    const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    const openaiKey = process.env.OPENAI_API_KEY;

    if (!geminiKey && !openaiKey) {
      return NextResponse.json({
        available: false,
        reason: "no_api_key",
      });
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ error: "Archivo no enviado" }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const base64 = Buffer.from(arrayBuffer).toString("base64");
    const mimeType = file.type || "image/jpeg";

    // 1. Prioridad: Google Gemini (soporta imágenes Y PDFs de manera nativa)
    if (geminiKey) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: EXTRACTION_PROMPT },
                {
                  inlineData: {
                    mimeType,
                    data: base64,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
          },
        }),
      });

      if (res.ok) {
        const json = await res.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || "";
        const parsed = cleanJsonResponse(text);
        if (parsed) {
          return NextResponse.json({
            available: true,
            source: "ai_vision",
            data: parsed,
          });
        }
      }
    }

    // 2. Fallback: OpenAI Vision (solo imágenes)
    if (openaiKey && mimeType.startsWith("image/")) {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature: 0.1,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: EXTRACTION_PROMPT },
                {
                  type: "image_url",
                  image_url: {
                    url: `data:${mimeType};base64,${base64}`,
                  },
                },
              ],
            },
          ],
        }),
      });

      if (res.ok) {
        const json = await res.json();
        const text = json?.choices?.[0]?.message?.content || "";
        const parsed = cleanJsonResponse(text);
        if (parsed) {
          return NextResponse.json({
            available: true,
            source: "ai_vision",
            data: parsed,
          });
        }
      }
    }

    return NextResponse.json({
      available: false,
      reason: "extraction_failed",
    });
  } catch (err: any) {
    console.error("Error en /api/operaciones/ocr:", err);
    return NextResponse.json({
      available: false,
      reason: "error",
    });
  }
}
