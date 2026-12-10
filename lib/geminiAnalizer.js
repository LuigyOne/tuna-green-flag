import { GoogleGenAI, Type } from "@google/genai";

const MODELOS_GEMINI = [
  process.env.GEMINI_MODEL || "gemini-flash-latest",
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash",
];

const dictamenSchema = {
  type: Type.OBJECT,
  properties: {
    veredicto: {
      type: Type.STRING,
      enum: ["GREEN_FLAG", "ALERTA"],
    },
    score_confianza: {
      type: Type.INTEGER,
    },
    frase_gancho: {
      type: Type.STRING,
      description:
        "Comentario breve (máximo 15 palabras) con humor ligero e ingenioso sobre banderas o citas basado en los hallazgos reales, sin insultar ni difamar.",
    },
    resumen_ia: {
      type: Type.STRING,
      description:
        "Dictamen ejecutivo formal, objetivo y neutro (2 a 3 oraciones) apto para auditoría o sistemas ERP.",
    },
    banderas_rojas: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    recomendacion: {
      type: Type.STRING,
    },
  },
  required: [
    "veredicto",
    "score_confianza",
    "frase_gancho",
    "resumen_ia",
    "banderas_rojas",
    "recomendacion",
  ],
};

function evaluacionDeterministica(hallazgos) {
  const alertas = hallazgos.filter((h) => h.estado_semaforo === "ALERTA");
  const esAlerta = alertas.length > 0;
  const score = esAlerta ? Math.max(20, 85 - alertas.length * 30) : 95;

  return {
    veredicto: esAlerta ? "ALERTA" : "GREEN_FLAG",
    score_confianza: score,
    frase_gancho: esAlerta
      ? "Mejor revisa el mapa antes de dar el siguiente paso: hay alertas encendidas."
      : "Bandera verde despejada: sin deudas ni sorpresas ocultas en el radar.",
    resumen_ia: esAlerta
      ? `La verificación OSINT en fuentes públicas del Ecuador detectó ${alertas.length} alerta(s) institucional(es) que requieren revisión documental antes de proceder.`
      : "La consulta automatizada en SRI, Función Judicial y SUPA no registra novedades adversas ni alertas vigentes al momento de la verificación.",
    banderas_rojas: alertas.map((a) => `${a.fuente}: ${a.titulo}`),
    recomendacion: esAlerta
      ? "Solicitar respaldos documentales o certificados oficiales actualizados antes de formalizar relación."
      : "Perfil apto para continuar con el proceso de vinculación o validación.",
    _modeloUsado: "reglas-deterministicas-fallback",
  };
}

export async function generarDictamenIA(cedulaEnmascarada, nombre, hallazgos) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return evaluacionDeterministica(hallazgos);
  }

  const ai = new GoogleGenAI({ apiKey });

  const systemInstruction = `Eres el motor de análisis de debida diligencia de TUNA GREEN FLAG en Ecuador.
Evalúa exclusivamente los resultados oficiales recibidos (SRI, Función Judicial, SUPA).
REGLAS ESTRICTAS:
1. Si al menos una fuente tiene estado_semaforo "ALERTA", el veredicto DEBE ser "ALERTA" y score_confianza <= 60.
2. Si no hay alertas, el veredicto es "GREEN_FLAG" y score_confianza entre 85 y 100.
3. En 'frase_gancho': usa humor ligero e ingenioso enfocado en la precaución ("bandera verde", "revisar el mapa"), máximo 15 palabras, sin insultar ni difamar.
4. En 'resumen_ia': mantén un tono 100% formal, técnico y objetivo apto para ERP y cumplimiento.`;

  const prompt = `Sujeto consultado: ${nombre || "No identificado"} (ID: ${cedulaEnmascarada}).
Resultados institucionales obtenidos:
${JSON.stringify(hallazgos, null, 2)}`;

  for (const modelo of MODELOS_GEMINI) {
    try {
      const response = await ai.models.generateContent({
        model: modelo,
        contents: prompt,
        config: {
          systemInstruction,
          temperature: 0.25,
          responseMimeType: "application/json",
          responseSchema: dictamenSchema,
        },
      });

      const texto = response.text;
      const parsed = JSON.parse(texto);
      return {
        ...parsed,
        _modeloUsado: modelo,
      };
    } catch (err) {
      console.warn(`Fallback Gemini [${modelo}] falló:`, err.message);
    }
  }

  return evaluacionDeterministica(hallazgos);
}