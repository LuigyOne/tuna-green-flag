"use client";

import { useState, useEffect, useRef } from "react";
import { supabase } from "@/lib/supabaseClient";

const FUENTES_RODILLOS = [
  { id: "SRI", nombre: "SRI Ecuador", subtitulo: "Catastro tributario y RUC", simbolo: "RUC" },
  { id: "JUDICIAL", nombre: "Función Judicial", subtitulo: "Procesos y causas", simbolo: "EXP" },
  { id: "SUPA", nombre: "Sistema SUPA", subtitulo: "Pensiones alimenticias", simbolo: "SUPA" },
];

const SIMBOLOS = [
  "RUC ACTIVO",
  "SIN DEUDAS",
  "PROCESOS",
  "SUPA",
  "VERIFICANDO...",
  "GREEN FLAG",
  "ALERTA",
];

const ESTADOS = {
  GREEN_FLAG: { tono: "green", etiqueta: "GREEN FLAG" },
  ALERTA: { tono: "red", etiqueta: "ALERTA" },
  SIN_CONFIRMAR: { tono: "amber", etiqueta: "SIN CONFIRMAR" },
};

function IconoPez() {
  return <span className="tuna-fish" aria-hidden="true" />;
}

function Rodillo({ fuente, dato, cargando, completo }) {
  const girando = cargando && !dato;
  const estado = dato || completo
    ? ESTADOS[dato?.estado_semaforo] ?? ESTADOS.SIN_CONFIRMAR
    : null;

  return (
    <div className="slot-reel" data-tone={estado?.tono}>
      <h3 className="slot-source">{fuente.nombre}</h3>
      <div className="slot-window">
        {girando ? (
          <>
            <div className="slot-tape" aria-hidden="true">
              {[0, 1].map((vuelta) => (
                <div key={vuelta}>
                  {SIMBOLOS.map((simbolo) => (
                    <div className="slot-symbol" key={simbolo}>{simbolo}</div>
                  ))}
                </div>
              ))}
            </div>
            <p className="sr-only">Consultando fuente</p>
          </>
        ) : estado ? (
          <div className="slot-landing">
            <span className="slot-status">{estado.etiqueta}</span>
            <p>{dato?.titulo || "Sin hallazgo disponible"}</p>
          </div>
        ) : (
          <span className="slot-idle" aria-hidden="true">{fuente.simbolo}</span>
        )}
      </div>
      <p className="slot-caption">{fuente.subtitulo}</p>
    </div>
  );
}

export default function TunaGreenFlagPage() {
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

  async function ejecutarConsulta(valorBusqueda) {
    const texto = (valorBusqueda ?? query).trim();
    if (!texto) return;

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
    setQuery(`${cand.cedula} — ${cand.nombre}`);
    ejecutarConsulta(cand.cedula);
  }

  const esGreenFlag = investigacion?.veredicto === "GREEN_FLAG";

  return (
    <main className="tuna-shell">
      <header className="tuna-header">
        <div className="tuna-header-inner">
          <span className="tuna-mark"><IconoPez /></span>
          <h1>TUNA <span>GREEN FLAG</span></h1>
        </div>
      </header>

      <section className="tuna-content">
        <div className="tuna-intro">
          <h2>Debida diligencia <span>en Ecuador</span></h2>
          <p>Consulta registros del SRI, la Función Judicial y el SUPA con dictamen automatizado por IA.</p>
        </div>

        <div className="slot-cabinet">
          <div className="slot-bezel" role="status" data-active={cargando}>
            <span className="slot-led" aria-hidden="true" />
            {cargando
              ? "RODILLOS EN SINCRONÍA REALTIME..."
              : investigacion
                ? "DICTAMEN COMPLETADO"
                : "LISTO PARA AUDITAR"}
          </div>

          <div className="slot-deck">
            <div className="slot-reels">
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
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cédula (10 dígitos), RUC o apellidos y nombres"
                disabled={cargando}
              />
            </form>

            <button
              className="slot-pull"
              type="submit"
              form="consulta"
              disabled={cargando || !query.trim()}
              data-pulled={cargando}
            >
              <span className="slot-lever" aria-hidden="true"><span /></span>
              <span className="slot-pull-label">{cargando ? "Auditando…" : "Verificar"}</span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <div role="alert" className="w-full p-4 rounded-xl bg-amber-50 border border-amber-500/30 text-amber-900 text-sm">
            {errorMsg}
          </div>
        )}

        {candidatos.length > 0 && (
          <div className="w-full bg-neutral-50 border border-neutral-200 rounded-2xl p-5">
            <h3 className="text-sm font-bold text-neutral-800 mb-1">
              Múltiples coincidencias encontradas en el catastro SRI
            </h3>
            <p className="text-xs text-neutral-600 mb-4">
              Selecciona el titular exacto para ejecutar la auditoría completa:
            </p>
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {candidatos.map((c) => (
                <button
                  key={c.ruc}
                  onClick={() => seleccionarCandidato(c)}
                  className="w-full text-left p-3 rounded-xl bg-white hover:bg-emerald-50 border border-neutral-200 hover:border-emerald-500/40 transition flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div>
                    <p className="font-semibold text-sm text-neutral-950">
                      {c.nombre}
                    </p>
                    <p className="text-xs text-neutral-600 mt-0.5">
                      ID: {c.cedula.slice(0, 4)}****{c.cedula.slice(-2)} · RUC{" "}
                      {c.estado}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-emerald-800 shrink-0">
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
                ? "border-emerald-500/50 bg-gradient-to-b from-emerald-50 to-white"
                : "border-rose-500/50 bg-gradient-to-b from-rose-50 to-white"
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-neutral-200">
              <div>
                <div className="flex flex-wrap items-center gap-2.5 mb-1">
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-black tracking-wide ${
                      esGreenFlag
                        ? "bg-[#3ecf8e] text-neutral-950"
                        : "bg-rose-100 text-neutral-950"
                    }`}
                  >
                    {esGreenFlag ? "GREEN FLAG" : "ALERTA DETECTADA"}
                  </span>
                  {desdeCache && (
                    <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-neutral-100 text-neutral-700 border border-neutral-300">
                      Caché LOPDP (TTL 30m)
                    </span>
                  )}
                </div>
                <h3 className="text-xl sm:text-2xl font-bold text-neutral-950 mt-2">
                  {investigacion.nombre_detectado}
                </h3>
                <p className="text-xs text-neutral-600 mt-0.5">
                  Identificación auditada: {investigacion.cedula_enmascarada} ·
                  Motor IA: {investigacion.modelo_ia_usado}
                </p>
              </div>

              <div className="text-right">
                <span className="text-xs uppercase tracking-wider text-neutral-600 block">
                  Índice de Confianza
                </span>
                <span
                  className={`slot-score ${
                    esGreenFlag ? "text-emerald-800" : "text-rose-800"
                  }`}
                >
                  {investigacion.score_confianza}
                  <span className="text-lg text-neutral-600">/100</span>
                </span>
              </div>
            </div>

            <div className="my-5 p-4 rounded-2xl bg-white border border-neutral-200">
              <p className="text-base sm:text-lg font-semibold text-neutral-900">
                “{investigacion.frase_gancho}”
              </p>
            </div>

            <div className="flex items-center justify-between">
              <button
                type="button"
                aria-expanded={mostrarInformeFormal}
                onClick={() => setMostrarInformeFormal((prev) => !prev)}
                className="text-xs font-bold uppercase tracking-wider px-4 py-2.5 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-neutral-800 transition cursor-pointer"
              >
                {mostrarInformeFormal
                  ? "Ocultar informe formal"
                  : "Ver informe formal (ERP / Auditoría)"}
              </button>
            </div>

            {mostrarInformeFormal && (
              <div className="mt-5 pt-5 border-t border-neutral-200 space-y-4 text-sm text-neutral-700">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-600 mb-1">
                    Dictamen Ejecutivo
                  </h4>
                  <p className="leading-relaxed text-neutral-800">
                    {investigacion.resumen_ia}
                  </p>
                </div>

                {Array.isArray(investigacion.banderas_rojas) &&
                  investigacion.banderas_rojas.length > 0 && (
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-rose-800 mb-1.5">
                        Observaciones Detectadas
                      </h4>
                      <ul className="list-disc list-inside space-y-1 text-rose-900">
                        {investigacion.banderas_rojas.map((b, idx) => (
                          <li key={idx}>{b}</li>
                        ))}
                      </ul>
                    </div>
                  )}
              </div>
            )}
          </div>
        )}
      </section>

      <footer className="border-t border-neutral-200 bg-[#f8f8f8] py-6 px-4 text-center">
        <p className="max-w-3xl mx-auto text-[11px] text-neutral-600 leading-relaxed">
          <strong className="text-neutral-600">
            Aviso de Transparencia y Protección de Datos (LOPDP Ecuador):
          </strong>{" "}
          TUNA GREEN FLAG consulta exclusivamente registros públicos abiertos
          por mandato legal (SRI, Función Judicial y SUPA) con fines
          informativos y de debida diligencia. No almacenamos bases de datos
          permanentes de ciudadanos: las consultas utilizan índices
          seudonimizados (SHA-256) y caducan automáticamente en 30 minutos.
        </p>
      </footer>
    </main>
  );
}
