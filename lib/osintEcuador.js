const TIMEOUT_MS = 9000;

const HEADERS_BASE = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
};

async function fetchConTimeout(url, options = {}, timeoutMs = TIMEOUT_MS) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(id);
  }
}

export async function buscarCandidatosPorNombre(nombre) {
  const limpio = nombre.trim().toUpperCase();
  const url = `https://srienlinea.sri.gob.ec/sri-catastro-sujeto-servicio-internet/rest/ConsolidadoContribuyente/obtenerPorNombresRazonSocial?razonSocial=${encodeURIComponent(limpio)}`;

  try {
    const res = await fetchConTimeout(url, {
      headers: { ...HEADERS_BASE, Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`SRI HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data)) return [];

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
  const ruc = `${cedula.trim()}001`;
  const url = `https://srienlinea.sri.gob.ec/sri-catastro-sujeto-servicio-internet/rest/ConsultaRuc/obtenerPorNumerosRuc?&ruc=${ruc}`;

  const res = await fetchConTimeout(url, {
    headers: { ...HEADERS_BASE, Accept: "application/json" },
  });

  if (res.status === 204 || res.status === 404) {
    return {
      fuente: "SRI",
      estado_semaforo: "GREEN_FLAG",
      titulo: "Sin RUC registrado",
      detalle: { ruc, estado: "NO_REGISTRADO", razonSocial: null },
    };
  }
  if (!res.ok) throw new Error(`SRI HTTP ${res.status}`);

  const data = await res.json();
  const c = Array.isArray(data?.contribuyentes)
    ? data.contribuyentes[0]
    : Array.isArray(data)
      ? data[0]
      : data;

  if (!c?.numeroRuc) {
    return {
      fuente: "SRI",
      estado_semaforo: "GREEN_FLAG",
      titulo: "Sin RUC registrado",
      detalle: { ruc, estado: "NO_REGISTRADO", razonSocial: null },
    };
  }

  const estado = String(c.estadoContribuyenteRuc || "ACTIVO").toUpperCase();
  const esAlerta = estado === "SUSPENDIDO" || estado === "PASIVO";

  return {
    fuente: "SRI",
    estado_semaforo: esAlerta ? "ALERTA" : "GREEN_FLAG",
    titulo: `RUC ${estado}`,
    detalle: {
      ruc: c.numeroRuc,
      razonSocial: c.razonSocial || null,
      estado,
      tipoContribuyente: c.tipoContribuyente || null,
      actividad: c.actividadEconomicaPrincipal || null,
    },
  };
}

async function consultarJudicial(cedula) {
  const url = `https://consultas.funcionjudicial.gob.ec/informacionjudicialindividual/api/defensorPenal/buscarPorNombreCedula/${cedula.trim()}/1/10/cedula`;

  const res = await fetchConTimeout(url, {
    method: "POST",
    headers: {
      ...HEADERS_BASE,
      Accept: "application/json, text/plain, */*",
      "Content-Type": "application/json;charset=UTF-8",
      Origin: "https://consultas.funcionjudicial.gob.ec",
      Referer:
        "https://consultas.funcionjudicial.gob.ec/informacionjudicialindividual/pages/index.jsf",
    },
    body: "{}",
  });

  if (!res.ok) throw new Error(`Judicial HTTP ${res.status}`);

  const json = await res.json();
  const actuaciones = Array.isArray(json.respuesta) ? json.respuesta : [];
  const juiciosMap = new Map();

  for (const j of actuaciones) {
    if (!juiciosMap.has(j.idJuicio)) {
      juiciosMap.set(j.idJuicio, {
        idJuicio: j.idJuicio,
        materia: j.nombreMateria,
        tipoAccion: j.nombreTipoAccion,
        delito: j.nombreDelito,
        provincia: j.nombreProvincia,
        estado: j.estadoActual,
        ultimaProvidencia: j.fechaProvidencia,
        judicatura: j.nombreJudicatura,
      });
    }
  }

  const juicios = Array.from(juiciosMap.values());
  const total = juicios.length;

  return {
    fuente: "JUDICIAL",
    estado_semaforo: total > 0 ? "ALERTA" : "GREEN_FLAG",
    titulo:
      total > 0
        ? `${total} proceso(s) judicial(es) detectado(s)`
        : "Sin procesos judiciales registrados",
    detalle: {
      totalProcesos: total,
      totalActuaciones: actuaciones.length,
      muestra: juicios.slice(0, 5),
    },
  };
}

async function consultarSUPA(cedula) {
  const urlSUPA =
    "https://supa.funcionjudicial.gob.ec/pensiones/publico/consulta.jsf";

  const resInit = await fetchConTimeout(urlSUPA, {
    headers: { ...HEADERS_BASE, Accept: "text/html,application/xhtml+xml" },
  });
  if (!resInit.ok) throw new Error(`SUPA GET HTTP ${resInit.status}`);

  const setCookies = resInit.headers.getSetCookie
    ? resInit.headers.getSetCookie()
    : [resInit.headers.get("set-cookie")].filter(Boolean);
  const cookieHeader = setCookies.map((c) => c.split(";")[0]).join("; ");

  const html = await resInit.text();
  const viewStateMatch = html.match(
    /name="javax\.faces\.ViewState"[^>]*value="([^"]+)"/
  );
  if (!viewStateMatch) throw new Error("SUPA ViewState no encontrado");

  const params = new URLSearchParams({
    "javax.faces.partial.ajax": "true",
    "javax.faces.source": "form:b_buscar_cedula",
    "javax.faces.partial.execute": "@all",
    "javax.faces.partial.render": "form:pResultado panelMensajes",
    "form:b_buscar_cedula": "form:b_buscar_cedula",
    form: "form",
    "form:t_texto_cedula": cedula.trim(),
    "javax.faces.ViewState": viewStateMatch[1],
  });

  const resPost = await fetchConTimeout(urlSUPA, {
    method: "POST",
    headers: {
      ...HEADERS_BASE,
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      "Faces-Request": "partial/ajax",
      "X-Requested-With": "XMLHttpRequest",
      Origin: "https://supa.funcionjudicial.gob.ec",
      Referer: urlSUPA,
      Cookie: cookieHeader,
    },
    body: params.toString(),
  });

  if (!resPost.ok) throw new Error(`SUPA POST HTTP ${resPost.status}`);

  const xml = await resPost.text();
  if (xml.includes("No se encuentra resultados.")) {
    return {
      fuente: "SUPA",
      estado_semaforo: "GREEN_FLAG",
      titulo: "Sin obligaciones registradas en SUPA",
      detalle: { tieneRegistro: false, totalTarjetas: 0, tarjetas: [] },
    };
  }

  const tbodyMatch = xml.match(
    /<tbody[^>]*id="[^"]*_data"[^>]*>([\s\S]*?)<\/tbody>/i
  );
  if (!tbodyMatch) {
    return {
      fuente: "SUPA",
      estado_semaforo: "GREEN_FLAG",
      titulo: "Sin obligaciones registradas en SUPA",
      detalle: { tieneRegistro: false, totalTarjetas: 0, tarjetas: [] },
    };
  }

  const tarjetas = [...tbodyMatch[1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)]
    .map((m) => {
      const celdas = [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(
        (td) => td[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
      );
      if (celdas.length < 5) return null;
      return {
        codigoTarjeta: celdas[0],
        numeroProceso: celdas[1],
        dependencia: celdas[2],
        tipoPension: celdas[3],
        intervinientes: celdas[4],
      };
    })
    .filter(Boolean);

  const tienePensiones = tarjetas.length > 0;

  return {
    fuente: "SUPA",
    estado_semaforo: tienePensiones ? "ALERTA" : "GREEN_FLAG",
    titulo: tienePensiones
      ? `Registro activo en sistema SUPA (${tarjetas.length} tarjeta(s))`
      : "Sin obligaciones registradas en SUPA",
    detalle: {
      tieneRegistro: tienePensiones,
      totalTarjetas: tarjetas.length,
      tarjetas,
    },
  };
}

export async function consultarFuentesParalelo(cedula, onHallazgo) {
  const tareas = [
    { fuente: "SRI", fn: () => consultarSRI(cedula) },
    { fuente: "JUDICIAL", fn: () => consultarJudicial(cedula) },
    { fuente: "SUPA", fn: () => consultarSUPA(cedula) },
  ];

  const resultados = [];

  await Promise.allSettled(
    tareas.map(async (tarea) => {
      try {
        const hallazgo = await tarea.fn();
        resultados.push(hallazgo);
        if (onHallazgo) await onHallazgo(hallazgo);
      } catch (err) {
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

  return resultados;
}