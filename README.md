# TUNA RED FLAG — Radar OSINT de Verificación y Debida Diligencia (Ecuador)

**TUNA RED FLAG** es una aplicación web de inteligencia de fuentes abiertas (**OSINT**) diseñada para automatizar consultas preliminares de debida diligencia (*due diligence*) sobre registros públicos abiertos en Ecuador, combinando una interfaz interactiva tipo máquina arcade con análisis ejecutivo impulsado por IA.

---

## 🎯 Propósito del Proyecto

En procesos de contratación, validación comercial, arrendamiento o prevención de riesgos, consultar manualmente múltiples portales estatales ecuatorianos suele ser lento y fragmentado. **TUNA RED FLAG** demuestra cómo orquestar consultas paralelas y autónomas en tiempo real sobre fuentes públicas oficiales y prensa abierta, presentando tanto un indicador visual inmediato como un informe ejecutivo estructurado bajo principios de minimización de datos.

---

## ✨ Características Principales

- **Conectores OSINT Autónomos (Ecuador):**
  - **SRI Ecuador:** Consulta directa del estado del RUC, tipo de contribuyente y actividad económica principal, incluyendo un motor de **desambiguación por nombres y apellidos** mediante resolución de tokens.
  - **Función Judicial (SATJE):** Verificación directa de procesos y actuaciones judiciales públicas asociadas a una identificación.
  - **Sistema SUPA:** Consulta de registros activos de obligaciones por pensiones alimenticias mediante gestión dinámica de sesión y estado AJAX.
- **Huella Digital y Prensa Abierta:**
  - Integración paralela con **Serper** (Google Search Ecuador) y **Tavily** para detectar menciones públicas en medios de comunicación, boletines oficiales y portales abiertos, con identificación visual del dominio fuente.
- **Síntesis Ejecutiva con Gemini:**
  - Generación de un índice de confianza (`0–100`), veredicto (`GREEN FLAG` o `RED FLAG · ALERTA`), resumen ejecutivo y detección de observaciones mediante modelos Gemini Flash con cadena de respaldo determinística.
- **Arquitectura en Tiempo Real y Caché Efímera:**
  - Streaming de hallazgos en vivo mediante **Supabase Realtime** hacia los rodillos de la interfaz y caché temporal con expiración automática.
- **Privacidad por Diseño (LOPDP Ecuador):**
  - Seudonimización de identificaciones mediante hash criptográfico (**SHA-256**), enmascaramiento visual en pantalla (`1712****64`) y purga automática de registros cada **30 minutos**.

---

## 🛠️ Stack Tecnológico

- **Frontend & API Routes:** Next.js (App Router), React, Tailwind CSS
- **Base de Datos & Realtime:** Supabase (PostgreSQL + Realtime Subscriptions)
- **Inteligencia Artificial:** Google GenAI SDK (`gemini-3.5-flash-lite` / `gemini-3.8-flash`)
- **Búsqueda Web OSINT:** Serper API + Tavily Search API
- **Despliegue:** Vercel

---

## 🚀 Instalación y Ejecución Local

1. **Clona el repositorio:**
   ```bash
   git clone https://github.com/LuigyOne/tuna-green-flag.git
   cd tuna-green-flag
   ```

2. **Instala las dependencias:**
   ```bash
   npm install
   ```

3. **Configura las variables de entorno:**
   Crea un archivo `.env.local` en la raíz del proyecto basado en `.env.example`:
   ```env
   # Supabase
   NEXT_PUBLIC_SUPABASE_URL=tu_url_de_supabase
   NEXT_PUBLIC_SUPABASE_ANON_KEY=tu_anon_key_de_supabase
   SUPABASE_SERVICE_ROLE_KEY=tu_service_role_key_de_supabase

   # Seguridad / Privacidad (Salt para hashing SHA-256)
   HASH_SALT=una_cadena_secreta_aleatoria

   # Google Gemini
   GEMINI_API_KEY=tu_api_key_de_google_ai_studio
   GEMINI_MODEL=gemini-3.5-flash-lite

   # Enriquecimiento Web OSINT (Opcional para huella digital y prensa)
   SERPER_API_KEY=tu_api_key_de_serper
   TAVILY_API_KEY=tu_api_key_de_tavily
   ```

4. **Configura la base de datos en Supabase:**
   Ejecuta el script ubicado en `supabase/schema.sql` dentro del **SQL Editor** de tu proyecto en Supabase y habilita Realtime para la tabla `hallazgos`.

5. **Inicia el servidor de desarrollo:**
   ```bash
   npm run dev
   ```
   Abre [http://localhost:3000](http://localhost:3000) en tu navegador.

---
## Capturas de Pantalla

### Vista de Escritorio (Cabina Cyber-Arcade)
![Cabina TUNA RED FLAG en Escritorio](docs/screenshots/pc_cap1.png)

### Experiencia Móvil Responsiva y Flujo de Auditoría

| Cabina Inicial | Dictamen y Semáforo | Informe Formal + Huella Web |
| :---: | :---: | :---: |
| <img src="docs/screenshots/smartphone_cap1.png" alt="Cabina móvil" width="240" /> | <img src="docs/screenshots/smartphone_cap2.png" alt="Dictamen móvil" width="240" /> | <img src="docs/screenshots/smartphone_cap3.png" alt="Informe formal móvil" width="240" /> |
---
## 🏆 Origen del Proyecto (BuilderDay Hackathon)

Este proyecto fue concebido y levantado inicialmente durante el **BuilderDay Hackathon** convocado por **Supabase** y **OpenAI / Codex**, donde nació como un prototipo experimental de verificación rápida de fuentes públicas bajo la premisa de demostrar cómo la orquestación de APIs abiertas, bases de datos en tiempo real y modelos de lenguaje pueden transformar consultas burocráticas dispersas en una experiencia interactiva auditable. Posteriormente evolucionó hacia una arquitectura autónoma desplegada en Vercel, incorporando desambiguación tributaria, huella digital abierta y controles de privacidad alineados con la LOPDP de Ecuador.
---
## ⚖️ Aviso Legal, Transparencia y Protección de Datos (Disclaimers)

1. **Fuentes Exclusivamente Públicas:**
   TUNA RED FLAG consulta únicamente información de acceso público abierta por mandato legal en la República del Ecuador (SRI, Función Judicial y SUPA) e índices públicos de prensa en internet. No vulnera sistemas privados, no elude controles de autenticación ni accede a bases de datos restringidas.
2. **Cumplimiento de la Ley Orgánica de Protección de Datos Personales (LOPDP - Ecuador):**
   Este proyecto aplica principios de **minimización de datos y limitación del plazo de conservación**:
   - No se construyen perfiles permanentes ni bases de datos históricas de ciudadanos.
   - Las consultas se indexan mediante hashes unidireccionales (`SHA-256`) y se eliminan automáticamente tras **30 minutos** (TTL).
3. **Carácter Informativo y Limitación de Responsabilidad:**
   Los resultados, puntuaciones y resúmenes generados por inteligencia artificial tienen fines estrictamente **informativos, educativos y de demostración tecnológica**. Pueden existir homónimos en búsquedas web abiertas o latencias/indisponibilidades temporales en los portales estatales consultados. **Este sistema no constituye asesoría legal, financiera ni una certificación oficial de antecedentes**, y nunca debe utilizarse como único criterio para tomar decisiones que afecten derechos de terceros sin verificación directa en las entidades competentes.
4. **Uso Ético:**
   El autor no se hace responsable por el uso indebido de este código. Quien despliegue o utilice esta herramienta es responsable de cumplir con la normativa vigente de protección de datos y uso legítimo de información pública en su jurisdicción.

---

## 📄 Licencia

Distribuido bajo licencia **MIT**. Consulta el archivo `LICENSE` (si aplica) o utilízalo libremente manteniendo las atribuciones y avisos legales correspondientes.