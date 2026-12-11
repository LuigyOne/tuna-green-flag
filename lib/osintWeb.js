const WEB_TIMEOUT_MS = 4500;

async function fetchConTimeout(url, options = {}, timeoutMs = WEB_TIMEOUT_MS) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(id);
  }
}

function extraerDominio(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function extraerMiniatura(url, imageUrl = null) {
  if (imageUrl) return imageUrl;
  try {
    const { hostname } = new URL(url);
    return `https://www.google.com/s2/favicons?domain=${hostname}&sz=128`;
  } catch {
    return null;
  }
}

export async function consultarSerper(nombre, cedula) {
  const apiKey = process.env.SERPER_API_KEY;
  if (!apiKey || (!nombre && !cedula)) {
    return { disponible: false, resultados: [] };
  }

  const query = nombre
    ? `"${nombre.trim()}" Ecuador`
    : `"${cedula.trim()}" Ecuador`;

  try {
    const res = await fetchConTimeout("https://google.serper.dev/search", {
      method: "POST",
      headers: {
        "X-API-KEY": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        q: query,
        gl: "ec",
        hl: "es",
        num: 5,
      }),
    });

    if (!res.ok) throw new Error(`Serper HTTP ${res.status}`);
    const data = await res.json();
    const organic = Array.isArray(data?.organic) ? data.organic : [];

    return {
      disponible: true,
      query,
      resultados: organic.slice(0, 5).map((item) => {
        const enlace = item.link || "";
        return {
          fuente: "Serper (Google EC)",
          titulo: item.title || "Sin título",
          enlace,
          dominio: extraerDominio(enlace),
          imagen: extraerMiniatura(
            enlace,
            item.imageUrl || item.thumbnailUrl || null
          ),
          fragmento: item.snippet || "",
          fecha: item.date || null,
        };
      }),
    };
  } catch (err) {
    console.warn("Fallo consulta Serper:", err.message);
    return { disponible: false, error: err.message, resultados: [] };
  }
}

export async function consultarTavily(nombre, cedula) {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey || (!nombre && !cedula)) {
    return { disponible: false, resultados: [] };
  }

  const query = nombre
    ? `"${nombre.trim()}" Ecuador noticias antecedentes`
    : `"${cedula.trim()}" Ecuador`;

  try {
    const res = await fetchConTimeout("https://api.tavily.com/search", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        api_key: apiKey,
        query,
        search_depth: "basic",
        max_results: 5,
        include_answer: false,
      }),
    });

    if (!res.ok) throw new Error(`Tavily HTTP ${res.status}`);
    const data = await res.json();
    const results = Array.isArray(data?.results) ? data.results : [];

    return {
      disponible: true,
      query,
      resultados: results.slice(0, 5).map((item) => {
        const enlace = item.url || "";
        return {
          fuente: "Tavily OSINT",
          titulo: item.title || "Sin título",
          enlace,
          dominio: extraerDominio(enlace),
          imagen: extraerMiniatura(enlace),
          fragmento: String(item.content || "").slice(0, 320),
          score: item.score ?? null,
        };
      }),
    };
  } catch (err) {
    console.warn("Fallo consulta Tavily:", err.message);
    return { disponible: false, error: err.message, resultados: [] };
  }
}

export async function consultarHuellaWebParalelo(nombre, cedula) {
  const [serper, tavily] = await Promise.all([
    consultarSerper(nombre, cedula),
    consultarTavily(nombre, cedula),
  ]);

  return {
    serper,
    tavily,
    totalMenciones:
      (serper.resultados?.length || 0) + (tavily.resultados?.length || 0),
  };
}