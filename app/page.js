"use client";

import { useState, useEffect, useRef } from "react";
import { supabase } from "@/lib/supabaseClient";

const FUENTES_RODILLOS = [
  { id: "SRI", nombre: "SRI Ecuador", subtitulo: "Catastro tributario y RUC", simbolo: "RUC" },
  { id: "JUDICIAL", nombre: "Función Judicial", subtitulo: "Procesos y causas", simbolo: "JUDICIAL" },
  { id: "SUPA", nombre: "Sistema SUPA", subtitulo: "Pensiones alimenticias", simbolo: "SUPA" },
];

const ESTADOS = {
  GREEN_FLAG: { tono: "green", etiqueta: "GREEN FLAG" },
  ALERTA: { tono: "red", etiqueta: "ALERTA" },
  SIN_CONFIRMAR: { tono: "amber", etiqueta: "SIN CONFIRMAR" },
};

function enmascararInput(texto) {
  const limpio = String(texto || "").trim();
  const match = limpio.match(/^(\d{10})(?:\d{3})?(?:\s*[—-]\s*(.+))?$/);
  if (!match) return limpio;
  const ced = match[1];
  const sufijo = match[2] ? ` — ${match[2]}` : "";
  return `${ced.slice(0, 4)}****${ced.slice(-2)}${sufijo}`;
}

function IconoPez() {
  return (
    <svg className="tuna-fish" viewBox="0 0 64 64" aria-hidden="true">
      <path fill="#0b1220" stroke="currentColor" strokeWidth="2" d="M32 3 58 17v30L32 61 6 47V17Z" />
      <path fill="#EF4444" d="m25 25 9-11 5 9m-9 16 7 10 5-12" />
      <path fill="#e2e8f0" d="M22 29c10-12 26-10 33-1-6 11-21 13-33 6l-11 6 3-9-3-9Z" />
      <path fill="#F43F5E" d="M22 29c10-12 26-10 33-1-13-4-23-1-33 4l-8-1-3-9Z" />
      <path fill="#0b1220" d="M35 30l-9 6 4-7Z" />
      <circle cx="47" cy="27" r="1.8" fill="#0b1220" />
    </svg>
  );
}

function Rodillo({ fuente, dato, cargando, completo }) {
  const girando = cargando && !dato;
  const estado = dato || completo
    ? ESTADOS[dato?.estado_semaforo] ?? ESTADOS.SIN_CONFIRMAR
    : null;
  const simbolos = [fuente.simbolo, ...Object.values(ESTADOS).map(({ etiqueta }) => etiqueta)];
  const indice = estado ? simbolos.indexOf(estado.etiqueta) : 0;

  return (
    <div className="slot-reel" data-tone={estado?.tono} data-spinning={girando}>
      <h3 className="slot-source">{fuente.nombre}</h3>
      <div className="slot-indicators" aria-hidden="true"><i /><i /><i /></div>
      <div className="slot-frame">
        <div className="slot-window">
          {girando ? (
            <>
              <div className="slot-tape" aria-hidden="true">
                {[0, 1].map((vuelta) => (
                  <div key={vuelta}>
                    {simbolos.map((simbolo) => (
                      <div className="slot-symbol" key={simbolo}>{simbolo}</div>
                    ))}
                  </div>
                ))}
              </div>
              <span className="slot-motion-label">Consultando</span>
            </>
          ) : (
            <div className="slot-landing" key={indice}>
              <div className="slot-symbol slot-preview" aria-hidden="true">
                {simbolos[(indice + simbolos.length - 1) % simbolos.length]}
              </div>
              <div className="slot-symbol slot-current">{simbolos[indice]}</div>
              <div className="slot-symbol slot-preview" aria-hidden="true">
                {simbolos[(indice + 1) % simbolos.length]}
              </div>
            </div>
          )}
        </div>
        <div className="slot-payline" aria-hidden="true" />
      </div>
      <p className="slot-caption">{fuente.subtitulo}</p>
    </div>
  );
}

export default function TunaRedFlagPage() {
  const [query, setQuery] = useState("");
  const [cargando, setCargando] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [candidatos, setCandidatos] = useState([]);
  const [investigacion, setInvestigacion] = useState(null);
  const [desdeCache, setDesdeCache] = useState(false);
  const [hallazgosVivo, setHallazgosVivo] = useState({});
  const [mostrarInformeFormal, setMostrarInformeFormal] = useState(false);

  const canalRef = useRef(null);

  useEffect(() => {
    return () => {
      if (canalRef.current) {
        supabase.removeChannel(canalRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!cargando) return;

    const channel = supabase
      .channel("tuna-live-rodillos")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "hallazgos" },
        (payload) => {
          const nuevo = payload.new;
          if (nuevo?.fuente) {
            setHallazgosVivo((prev) => ({
              ...prev,
              [nuevo.fuente]: nuevo,
            }));
          }
        }
      )
      .subscribe();

    canalRef.current = channel;

    return () => {
      supabase.removeChannel(channel);
    };
  }, [cargando]);

  async function ejecutarConsulta(valorBusqueda, etiquetaVisual = null) {
    const texto = (valorBusqueda ?? query).trim();
    if (!texto || texto.includes("****")) return;

    setCargando(true);
    setErrorMsg("");
    setCandidatos([]);
    setInvestigacion(null);
    setDesdeCache(false);
    setHallazgosVivo({});
    setMostrarInformeFormal(false);

    try {
      const res = await fetch("/api/investigar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: texto }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "No se pudo completar la consulta.");
      }

      if (data.status === "SIN_COINCIDENCIAS") {
        setErrorMsg(data.mensaje);
        setCargando(false);
        return;
      }

      if (data.status === "MULTIPLES_CANDIDATOS") {
        setCandidatos(data.candidatos || []);
        setCargando(false);
        return;
      }

      if (data.status === "COMPLETADO" && data.investigacion) {
        const inv = data.investigacion;
        const mapaHallazgos = {};
        for (const h of inv.hallazgos || []) {
          mapaHallazgos[h.fuente] = h;
        }
        setHallazgosVivo(mapaHallazgos);
        setInvestigacion(inv);
        setDesdeCache(Boolean(data.desde_cache));
        setQuery(etiquetaVisual || enmascararInput(texto));
      }
    } catch (err) {
      setErrorMsg(err.message || "Error inesperado al consultar fuentes.");
    } finally {
      setCargando(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    ejecutarConsulta(query);
  }

  function seleccionarCandidato(cand) {
    const etiqueta = `${cand.cedula.slice(0, 4)}****${cand.cedula.slice(-2)} — ${cand.nombre}`;
    setQuery(etiqueta);
    ejecutarConsulta(cand.cedula, etiqueta);
  }

  const esGreenFlag = investigacion?.veredicto === "GREEN_FLAG";
  const bloqueadoPorMascara = query.includes("****");

  return (
    <main className="tuna-shell">
      <header className="tuna-header">
        <div className="tuna-header-inner">
          <span className="tuna-mark"><IconoPez /></span>
          <span className="tuna-wordmark">TUNA <span>RED FLAG</span></span>
          <span className="tuna-header-region">OSINT / Ecuador</span>
        </div>
      </header>

      <section className="tuna-content">
        <div className="slot-marquee">
          <IconoPez />
          <h1>TUNA <span>RED FLAG</span></h1>
          <p>Radar OSINT de Verificación y Debida Diligencia en Ecuador</p>
        </div>

        <div className="slot-cabinet">
          <div className="slot-bezel" role="status" data-active={cargando}>
            <span className="slot-led" aria-hidden="true" />
            {cargando
              ? (/^\d{10}(?:\D|$)/.test(query.trim())
                ? "CONSULTANDO CÉDULA… VERIFICANDO FUENTES EN TIEMPO REAL"
                : "CONSULTANDO… VERIFICANDO FUENTES EN TIEMPO REAL")
              : investigacion
                ? "DICTAMEN COMPLETADO"
                : errorMsg
                  ? "CONSULTA SIN RESULTADO"
                  : candidatos.length
                    ? "SELECCIONA UNA COINCIDENCIA"
                    : "LISTO PARA VERIFICAR"}
          </div>

          <div className="slot-deck">
            <div className="slot-reels grid-cols-3">
              {FUENTES_RODILLOS.map((fuente) => (
                <Rodillo
                  key={fuente.id}
                  fuente={fuente}
                  dato={cargando || investigacion ? hallazgosVivo[fuente.id] : null}
                  cargando={cargando}
                  completo={Boolean(investigacion)}
                />
              ))}
            </div>

            <form id="consulta" className="slot-controls" onSubmit={handleSubmit}>
              <label htmlFor="consulta-identidad">Identificación o nombre</label>
              <input
                id="consulta-identidad"
                type="text"
                value={query}
                onFocus={() => {
                  if (investigacion && query.includes("****")) {
                    setQuery("");
                  }
                }}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cédula, RUC o apellidos y nombres"
                disabled={cargando}
              />
            </form>

            <button
              className="slot-pull"
              type="submit"
              form="consulta"
              disabled={cargando || !query.trim() || bloqueadoPorMascara}
              data-pulled={cargando}
            >
              <span className="slot-lever" aria-hidden="true"><span /></span>
              <span className="slot-pull-label">{cargando ? "Verificando…" : "Verificar"}</span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <div role="alert" className="w-full p-4 rounded-xl bg-amber-950 border border-amber-500/30 text-amber-200 text-sm">
            {errorMsg}
          </div>
        )}

        {candidatos.length > 0 && (
          <div className="w-full bg-slate-900 border border-slate-700 rounded-2xl p-5">
            <h3 className="text-sm font-bold text-slate-200 mb-1">
              Múltiples coincidencias encontradas en el catastro SRI
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              Selecciona el titular exacto para ejecutar la auditoría completa:
            </p>
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {candidatos.map((c) => (
                <button
                  key={c.ruc}
                  onClick={() => seleccionarCandidato(c)}
                  className="w-full text-left p-3 rounded-xl bg-slate-950 hover:bg-emerald-950 border border-slate-700 hover:border-emerald-500/40 transition flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div>
                    <p className="font-semibold text-sm text-slate-100">
                      {c.nombre}
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      ID: {c.cedula.slice(0, 4)}****{c.cedula.slice(-2)} · RUC{" "}
                      {c.estado}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-emerald-300 shrink-0">
                    Auditar →
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {investigacion && (
          <div
            className={`slot-verdict w-full rounded-3xl border p-6 sm:p-8 ${
              esGreenFlag
                ? "border-emerald-500/50 bg-gradient-to-b from-emerald-950/70 to-slate-950"
                : "border-rose-500/50 bg-gradient-to-b from-rose-950/70 to-slate-950"
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-700">
              <div>
                <div className="flex flex-wrap items-center gap-2.5 mb-1">
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-black tracking-wide ${
                      esGreenFlag
                        ? "bg-emerald-400 text-slate-950"
                        : "bg-rose-400 text-slate-950"
                    }`}
                  >
                    {esGreenFlag ? "GREEN FLAG" : "RED FLAG · ALERTA"}
                  </span>
                  {desdeCache && (
                    <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-600">
                      Caché LOPDP (TTL 30m)
                    </span>
                  )}
                </div>
                <h3 className="text-xl sm:text-2xl font-bold text-slate-100 mt-2">
                  {investigacion.nombre_detectado}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Identificación auditada: {investigacion.cedula_enmascarada} ·
                  Motor IA: {investigacion.modelo_ia_usado}
                </p>
              </div>

              <div className="text-right">
                <span className="text-xs uppercase tracking-wider text-slate-400 block">
                  Índice de Confianza
                </span>
                <span
                  className={`slot-score ${
                    esGreenFlag ? "text-emerald-300" : "text-rose-300"
                  }`}
                >
                  {investigacion.score_confianza}
                  <span className="text-lg text-slate-400">/100</span>
                </span>
              </div>
            </div>

            <div className="my-5 p-4 rounded-2xl bg-slate-950 border border-slate-700">
              <p className="text-base sm:text-lg font-semibold text-slate-100">
                “{investigacion.frase_gancho}”
              </p>
            </div>

            <div className="flex items-center justify-between">
              <button
                type="button"
                aria-expanded={mostrarInformeFormal}
                onClick={() => setMostrarInformeFormal((prev) => !prev)}
                className="text-xs font-bold uppercase tracking-wider px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition cursor-pointer"
              >
                {mostrarInformeFormal
                  ? "Ocultar informe formal"
                  : "Ver informe formal (ERP / Auditoría)"}
              </button>
            </div>

            {mostrarInformeFormal && (() => {
              const hallazgoWeb = hallazgosVivo["WEB_OSINT"];
              const resultadosSerper = hallazgoWeb?.detalle?.serper || [];
              const resultadosTavily = hallazgoWeb?.detalle?.tavily || [];
              const mencionesWeb = [...resultadosSerper, ...resultadosTavily];

              return (
                <div className="mt-5 pt-5 border-t border-slate-700 space-y-5 text-sm text-slate-300">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                      Hallazgos por fuente oficial
                    </h4>
                    <dl className="space-y-2">
                      {FUENTES_RODILLOS.map((fuente) => {
                        const hallazgo = hallazgosVivo[fuente.id];
                        const estado = ESTADOS[hallazgo?.estado_semaforo] ?? ESTADOS.SIN_CONFIRMAR;
                        return (
                          <div className="report-finding" data-tone={estado.tono} key={fuente.id}>
                            <dt>{fuente.nombre} <span>{estado.etiqueta}</span></dt>
                            <dd>{hallazgo?.titulo || "Sin hallazgo disponible"}</dd>
                          </div>
                        );
                      })}
                    </dl>
                  </div>

                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                      Dictamen Ejecutivo
                    </h4>
                    <p className="leading-relaxed text-slate-200">
                      {investigacion.resumen_ia}
                    </p>
                  </div>

                  {Array.isArray(investigacion.banderas_rojas) &&
                    investigacion.banderas_rojas.length > 0 && (
                      <div>
                        <h4 className="text-xs font-bold uppercase tracking-wider text-rose-300 mb-1.5">
                          Observaciones Detectadas
                        </h4>
                        <ul className="list-disc list-inside space-y-1 text-rose-200">
                          {investigacion.banderas_rojas.map((b, idx) => (
                            <li key={idx}>{b}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                        Huella Digital y Prensa Abierta (Serper + Tavily)
                      </h4>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                        {mencionesWeb.length} coincidencia(s)
                      </span>
                    </div>

                    {mencionesWeb.length === 0 ? (
                      <p className="text-xs text-slate-400 bg-slate-950/70 border border-slate-800 rounded-xl p-3">
                        Sin menciones públicas relevantes detectadas en prensa o índices abiertos.
                      </p>
                    ) : (
                      <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                        {mencionesWeb.map((item, idx) => (
                          <a
                            key={`${item.enlace}-${idx}`}
                            href={item.enlace}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group flex items-center gap-3.5 p-3 rounded-xl bg-slate-950 hover:bg-slate-900 border border-slate-800 hover:border-rose-500/40 transition"
                          >
                            <div className="w-12 h-12 rounded-xl bg-slate-900 border border-slate-700 group-hover:border-rose-400/50 flex items-center justify-center overflow-hidden shrink-0">
                              {item.imagen ? (
                                <img
                                  src={item.imagen}
                                  alt={item.dominio || item.fuente}
                                  loading="lazy"
                                  className="w-7 h-7 object-contain"
                                />
                              ) : (
                                <span className="text-xs font-black text-slate-400">WEB</span>
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2 mb-0.5">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 truncate">
                                  {item.fuente} {item.dominio ? `· ${item.dominio}` : ""}
                                </span>
                                {item.fecha && (
                                  <span className="text-[10px] text-slate-500 shrink-0">
                                    {item.fecha}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs font-semibold text-slate-100 group-hover:text-rose-200 line-clamp-1">
                                {item.titulo}
                              </p>
                              {item.fragmento && (
                                <p className="text-xs text-slate-400 mt-0.5 line-clamp-2 leading-relaxed">
                                  {item.fragmento}
                                </p>
                              )}
                            </div>

                            <span className="text-xs font-bold text-slate-500 group-hover:text-rose-300 shrink-0">
                              ↗
                            </span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </section>

      <footer className="border-t border-slate-700 bg-slate-950 py-6 px-4 text-center">
        <p className="max-w-3xl mx-auto text-[11px] text-slate-400 leading-relaxed">
          <strong className="text-slate-400">
            Aviso de Transparencia y Protección de Datos (LOPDP Ecuador):
          </strong>{" "}
          TUNA RED FLAG consulta exclusivamente registros públicos abiertos
          por mandato legal (SRI, Función Judicial y SUPA) con fines
          informativos y de debida diligencia. No almacenamos bases de datos
          permanentes de ciudadanos: las consultas utilizan índices
          seudonimizados (SHA-256) y caducan automáticamente en 30 minutos.
        </p>
      </footer>
    </main>
  );
}