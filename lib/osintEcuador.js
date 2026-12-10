const TIMEOUT_MS = 6500;

async function fetchConTimeout(url, options = {}, timeoutMs = TIMEOUT_MS) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    return res;
  } finally {
    clearTimeout(id);
  }
}

export async function buscarCandidatosPorNombre(nombre) {
  const limpio = nombre.trim().toUpperCase();
  const url = `https://srienlinea.sri.gob.ec/sri-catastro-sujeto-servicio-internet/rest/ConsolidadoContribuyente/obtenerPorNombresRazonSocial?razonSocial=${encodeURIComponent(limpio)}`;

  try {
    const res = await fetchConTimeout(url, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`SRI HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data)) return [];

    // Deduplicar por cédula (primeros 10 dígitos)
    const mapa = new Map();
    for (const item of data) {
      const ruc = String(item.numeroRuc || "");
      if (ruc.length < 10) continue;
      const cedula = ruc.slice(0, 10);
      if (!mapa.has(cedula)) {
        mapa.set(cedula, {
          nombre: item.razonSocial || "CONTRIBUYENTE SIN RAZÓN SOCIAL",
          cedula,
          ruc,
          estado: item.estadoContribuyenteRuc || "NO REGISTRADO",
          actividad: item.actividadEconomicaPrincipal || "No especificada",
        });
      }
    }
    return Array.from(mapa.values()).slice(0, 15);
  } catch (err) {
    console.warn("Fallo pre-búsqueda SRI por nombre:", err.message);
    return [];
  }
}

async function consultarSRI(cedula) {
  const ruc = `${cedula}001`;
  const url = `https://srienlinea.sri.gob.ec/sri-catastro-sujeto-servicio-internet/rest/ConsultaRuc/obtenerPorNumerosRuc?&ruc=${ruc}`;
  const res = await fetchConTimeout(url, {
    headers: { Accept: "application/json" },
  });

  if (res.status === 204 || res.status === 404) {
    return {
      fuente: "SRI",
      estado_semaforo: "GREEN_FLAG",
      titulo: "Sin RUC activo registrado",
      detalle: { ruc, estado: "NO_REGISTRADO", razonSocial: null },
    };
  }
  if (!res.ok) throw new Error(`SRI HTTP ${res.status}`);

  const data = await res.json();
  const info = Array.isArray(data) ? data[0] : data;

  if (!info || !info.numeroRuc) {
    return {
      fuente: "SRI",
      estado_semaforo: "GREEN_FLAG",
      titulo: "Sin RUC registrado",
      detalle: { ruc, estado: "NO_REGISTRADO", razonSocial: null },
    };
  }

  const estado = String(info.estadoContribuyenteRuc || "").toUpperCase();
  const esAlerta = estado === "SUSPENDIDO" || estado === "PASIVO";

  return {
    fuente: "SRI",
    estado_semaforo: esAlerta ? "ALERTA" : "GREEN_FLAG",
    titulo: `RUC ${estado || "ACTIVO"}`,
    detalle: {
      ruc: info.numeroRuc,
      razonSocial: info.razonSocial || null,
      estado,
      tipoContribuyente: info.tipoContribuyente || null,
      actividad: info.actividadEconomicaPrincipal || null,
    },
  };
}

async function consultarJudicial(cedula) {
  const url = `https://consultas.funcionjudicial.gob.ec/informacionjudicialindividual/api/defensorPenal/buscarPorNombreCedula/${cedula.trim()}/1/10/cedula`;
  const res = await fetchConTimeout(url, {
    headers: { Accept: "application/json" },
  });

  if (!res.ok) throw new Error(`Judicial HTTP ${res.status}`);
  const data = await res.json();
  const lista = Array.isArray(data)
    ? data
    : Array.isArray(data?.content)
      ? data.content
      : [];

  const total = lista.length;
  return {
    fuente: "JUDICIAL",
    estado_semaforo: total > 0 ? "ALERTA" : "GREEN_FLAG",
    titulo:
      total > 0
        ? `${total} proceso(s) judicial(es) detectado(s)`
        : "Sin procesos judiciales registrados",
    detalle: {
      totalProcesos: total,
      muestra: lista.slice(0, 3),
    },
  };
}

async function consultarSUPA(cedula) {
  const baseUrl =
    "https://supa.funcionjudicial.gob.ec/pensiones/publico/consulta.jsf";

  // 1. GET inicial para extraer cookies y javax.faces.ViewState
  const resGet = await fetchConTimeout(baseUrl, {
    headers: { "User-Agent": "Mozilla/5.0" },
  });
  if (!resGet.ok) throw new Error(`SUPA GET HTTP ${resGet.status}`);

  const html = await resGet.text();
  const setCookie = resGet.headers.get("set-cookie") || "";
  const cookieHeader = setCookie
    .split(",")
    .map((c) => c.split(";")[0].trim())
    .filter(Boolean)
    .join("; ");

  const vsMatch = html.match(
    /name="javax\.faces\.ViewState"[^>]*value="([^"]+)"/i
  );
  const viewState = vsMatch ? vsMatch[1] : "";

  if (!viewState) {
    throw new Error("SUPA ViewState no encontrado");
  }

  // 2. POST JSF con cédula
  const form = new URLSearchParams();
  form.append("form", "form");
  form.append("form:t_texto_cedula", cedula);
  form.append("form:b_buscar_cedula", "");
  form.append("javax.faces.ViewState", viewState);

  const resPost = await fetchConTimeout(baseUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Cookie: cookieHeader,
      "User-Agent": "Mozilla/5.0",
    },
    body: form.toString(),
  });

  if (!resPost.ok) throw new Error(`SUPA POST HTTP ${resPost.status}`);
  const htmlResp = await resPost.text();

  const sinRegistros =
    /no se encontraron registros|no existen datos/i.test(htmlResp);
  const tieneTarjeta =
    !sinRegistros &&
    (/código tarjeta|alimentante|pensión/i.test(htmlResp) ||
      htmlResp.includes(cedula));

  return {
    fuente: "SUPA",
    estado_semaforo: tieneTarjeta ? "ALERTA" : "GREEN_FLAG",
    titulo: tieneTarjeta
      ? "Registro activo en sistema SUPA"
      : "Sin obligaciones registradas en SUPA",
    detalle: {
      tieneRegistro: tieneTarjeta,
    },
  };
}

async function consultarFallbackVPS(cedula) {
  const token = process.env.FUENTES_BACKUP_TOKEN;
  if (!token) return null;

  try {
    const res = await fetchConTimeout(
      `https://fuentes.digitalneuron.pro/consultar?cedula=${encodeURIComponent(cedula)}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
      },
      8000
    );
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function consultarFuentesParalelo(cedula, onHallazgo) {
  const tareas = [
    { fuente: "SRI", fn: () => consultarSRI(cedula) },
    { fuente: "JUDICIAL", fn: () => consultarJudicial(cedula) },
    { fuente: "SUPA", fn: () => consultarSUPA(cedula) },
  ];

  const resultados = [];
  let huboFallo = false;

  await Promise.allSettled(
    tareas.map(async (tarea) => {
      try {
        const hallazgo = await tarea.fn();
        resultados.push(hallazgo);
        if (onHallazgo) await onHallazgo(hallazgo);
      } catch (err) {
        huboFallo = true;
        const fallbackItem = {
          fuente: tarea.fuente,
          estado_semaforo: "SIN_CONFIRMAR",
          titulo: `Fuente temporalmente no disponible (${tarea.fuente})`,
          detalle: { error: err.message },
        };
        resultados.push(fallbackItem);
        if (onHallazgo) await onHallazgo(fallbackItem);
      }
    })
  );

  // Si alguna fuente falló por bloqueo de IP/timeout, intentar respaldo en VPS
  if (huboFallo) {
    const backup = await consultarFallbackVPS(cedula);
    if (backup && Array.isArray(backup.hallazgos)) {
      for (const h of backup.hallazgos) {
        const idx = resultados.findIndex((r) => r.fuente === h.fuente);
        if (idx !== -1 && resultados[idx].estado_semaforo === "SIN_CONFIRMAR") {
          resultados[idx] = h;
          if (onHallazgo) await onHallazgo(h);
        }
      }
    }
  }

  return resultados;
}