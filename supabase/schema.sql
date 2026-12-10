-- 1. Tabla principal de auditorías con TTL y seudonimización (LOPDP)
create table investigaciones (
  id uuid default gen_random_uuid() primary key,
  cedula_hash text not null,                      -- SHA-256 + salt para búsqueda en caché sin exponer el dato crudo
  cedula_enmascarada varchar(13) not null,        -- Ej: '0908****12' para historial visual seguro
  nombre_detectado text,
  estado text default 'PROCESANDO',               -- PROCESANDO | COMPLETADO | ERROR
  veredicto text,                                 -- GREEN_FLAG | ALERTA
  score_confianza integer,
  frase_gancho text,                              -- Comentario breve con humor ligero (citas/banderas)
  resumen_ia text,                                -- Dictamen ejecutivo formal (ERP / debida diligencia)
  banderas_rojas jsonb default '[]'::jsonb,
  modelo_ia_usado text,                           -- Trazabilidad del fallback chain de Gemini
  created_at timestamptz default now(),
  expires_at timestamptz default (now() + interval '30 minutes')
);

-- Índice para acelerar las consultas de caché vigente
create index idx_investigaciones_cache 
  on investigaciones (cedula_hash, estado, expires_at desc);

-- 2. Tabla de hallazgos por institución (dispara cada rodillo vía Realtime)
create table hallazgos (
  id uuid default gen_random_uuid() primary key,
  investigacion_id uuid references investigaciones(id) on delete cascade,
  fuente text not null,                           -- SRI | JUDICIAL | SUPA
  estado_semaforo text not null,                  -- GREEN_FLAG | ALERTA | SIN_CONFIRMAR
  titulo text,
  detalle jsonb default '{}'::jsonb,              -- Payload acotado de auditoría
  created_at timestamptz default now()
);

-- 3. Habilitar Supabase Realtime en ambas tablas
alter publication supabase_realtime add table investigaciones;
alter publication supabase_realtime add table hallazgos;

-- 4. Seguridad a nivel de fila (RLS)
alter table investigaciones enable row level security;
alter table hallazgos enable row level security;

-- Lectura pública controlada (solo registros no expirados para el cliente ANON_KEY)
create policy "Lectura publica de investigaciones vigentes"
  on investigaciones for select
  using (expires_at > now());

create policy "Lectura publica de hallazgos vinculados"
  on hallazgos for select
  using (
    exists (
      select 1 from investigaciones i
      where i.id = hallazgos.investigacion_id
        and i.expires_at > now()
    )
  );