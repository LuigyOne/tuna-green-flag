import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabaseServer";
import { hashCedula, enmascararCedula } from "@/lib/privacidad";
import {
  buscarCandidatosPorNombre,
  consultarFuentesParalelo,
} from "@/lib/osintEcuador";
import { consultarHuellaWebParalelo } from "@/lib/osintWeb";
import { generarDictamenIA } from "@/lib/geminiAnalizer";

export async function POST(request) {
  try {
    const body = await request.json();
    const rawQuery = String(body?.query || "").trim();

    if (!rawQuery) {
      return NextResponse.json(
        { error: "Ingresa una cédula, RUC o nombre completo." },
        { status: 400 }
      );
    }

    // Purga oportunista de registros expirados (cumplimiento LOPDP)
    await supabaseServer
      .from("investigaciones")
      .delete()
      .lt("expires_at", new Date().toISOString());

    const soloDigitos = rawQuery.replace(/\D/g, "");
    const esNumerico =
      /^\d{10}(\d{3})?$/.test(soloDigitos) &&
      soloDigitos.length === rawQuery.replace(/\s+/g, "").length;

    let cedula = "";
    let nombreDetectado = null;

    if (esNumerico) {
      cedula = soloDigitos.slice(0, 10);
    } else {
      // Pre-búsqueda por nombres en catastro público SRI
      const candidatos = await buscarCandidatosPorNombre(rawQuery);
      if (candidatos.length === 0) {
        return NextResponse.json({
          status: "SIN_COINCIDENCIAS",
          mensaje:
            "No se encontraron contribuyentes con ese nombre. Prueba ingresando los 10 dígitos de la cédula.",
        });
      }
      if (candidatos.length > 1) {
        return NextResponse.json({
          status: "MULTIPLES_CANDIDATOS",
          candidatos,
        });
      }
      cedula = candidatos[0].cedula;
      nombreDetectado = candidatos[0].nombre;
    }

    const cedulaHash = hashCedula(cedula);
    const cedulaEnmascarada = enmascararCedula(cedula);

    // 1. Verificar caché vigente (< 30 minutos)
    const { data: cacheVigente } = await supabaseServer
      .from("investigaciones")
      .select("*, hallazgos(*)")
      .eq("cedula_hash", cedulaHash)
      .eq("estado", "COMPLETADO")
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (cacheVigente) {
      return NextResponse.json({
        status: "COMPLETADO",
        desde_cache: true,
        investigacion: cacheVigente,
      });
    }

    // 2. Crear investigación padre en estado PROCESANDO
    const { data: nuevaInv, error: errInsert } = await supabaseServer
      .from("investigaciones")
      .insert({
        cedula_hash: cedulaHash,
        cedula_enmascarada: cedulaEnmascarada,
        nombre_detectado: nombreDetectado,
        estado: "PROCESANDO",
      })
      .select()
      .single();

    if (errInsert) {
      throw new Error(`Error Supabase insert: ${errInsert.message}`);
    }

    // 3. Ejecutar consultas estatales paralelas e insertar cada hallazgo en vivo (dispara Realtime en los 3 rodillos)
    const hallazgosObtenidos = await consultarFuentesParalelo(
      cedula,
      async (hallazgo) => {
        if (hallazgo.fuente === "SRI" && hallazgo.detalle?.razonSocial) {
          nombreDetectado = hallazgo.detalle.razonSocial;
        }
        await supabaseServer.from("hallazgos").insert({
          investigacion_id: nuevaInv.id,
          fuente: hallazgo.fuente,
          estado_semaforo: hallazgo.estado_semaforo,
          titulo: hallazgo.titulo,
          detalle: hallazgo.detalle || {},
        });
      }
    );

    // 3.5. Enriquecimiento web abierto (Serper + Tavily) para el Informe Formal y contexto IA
    const huellaWeb = await consultarHuellaWebParalelo(nombreDetectado, cedula);
    const hallazgoWeb = {
      fuente: "WEB_OSINT",
      estado_semaforo:
        huellaWeb.totalMenciones > 0 ? "SIN_CONFIRMAR" : "GREEN_FLAG",
      titulo:
        huellaWeb.totalMenciones > 0
          ? `${huellaWeb.totalMenciones} mención(es) abierta(s) en prensa y web`
          : "Sin menciones públicas relevantes en web",
      detalle: {
        totalMenciones: huellaWeb.totalMenciones,
        serper: huellaWeb.serper.resultados,
        tavily: huellaWeb.tavily.resultados,
      },
    };

    hallazgosObtenidos.push(hallazgoWeb);
    await supabaseServer.from("hallazgos").insert({
      investigacion_id: nuevaInv.id,
      fuente: hallazgoWeb.fuente,
      estado_semaforo: hallazgoWeb.estado_semaforo,
      titulo: hallazgoWeb.titulo,
      detalle: hallazgoWeb.detalle,
    });

    // 4. Generar dictamen con Gemini Flash (incluye SRI, Judicial, SUPA y huella web)
    const dictamen = await generarDictamenIA(
      cedulaEnmascarada,
      nombreDetectado,
      hallazgosObtenidos
    );

    // 5. Actualizar investigación final a COMPLETADO
    const { data: invFinal, error: errUpdate } = await supabaseServer
      .from("investigaciones")
      .update({
        nombre_detectado: nombreDetectado || "Ciudadano Consultado",
        estado: "COMPLETADO",
        veredicto: dictamen.veredicto,
        score_confianza: dictamen.score_confianza,
        frase_gancho: dictamen.frase_gancho,
        resumen_ia: dictamen.resumen_ia,
        banderas_rojas: dictamen.banderas_rojas || [],
        modelo_ia_usado: dictamen._modeloUsado,
      })
      .eq("id", nuevaInv.id)
      .select("*, hallazgos(*)")
      .single();

    if (errUpdate) {
      throw new Error(`Error Supabase update: ${errUpdate.message}`);
    }

    return NextResponse.json({
      status: "COMPLETADO",
      desde_cache: false,
      investigacion: invFinal,
    });
  } catch (err) {
    console.error("Error en /api/investigar:", err);
    return NextResponse.json(
      { error: err.message || "Error interno procesando la investigación." },
      { status: 500 }
    );
  }
}