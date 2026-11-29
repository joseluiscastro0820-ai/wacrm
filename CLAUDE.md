@AGENTS.md

# wacrm (Agent Free WhatsApp)

## Objetivo
CRM para WhatsApp Business: bandeja de entrada de conversaciones, pipelines de negocios (deals/CRM), plantillas de mensajes de WhatsApp, automatizaciones, catálogo de productos y mensajes interactivos. Pensado para que agentes humanos atiendan clientes reales por WhatsApp dentro de una sola app.

## Stack verificado
- Next.js (versión con cambios respecto al Next.js "de serie" — ver AGENTS.md: revisar `node_modules/next/dist/docs/` antes de usar una API que no se reconozca).
- TypeScript, Tailwind CSS.
- Supabase (Postgres + Auth + Storage) como backend — proyecto con migraciones en `supabase/migrations/`.
- next-intl para i18n (`messages/es.json`, `en.json`, `ko.json`).
- Vitest para pruebas, ESLint + Prettier para formato/análisis.
- Capacitor (`@capacitor/android`) — la app también empaqueta una versión Android (ver carpeta `android/`).
- Despliegue en Vercel (proyecto `wacrm`, dominio de producción `wacrm-two-swart.vercel.app`), con deploy automático al hacer push a `main` en GitHub (`joseluiscastro0820-ai/wacrm`).

## Arquitectura
- `src/app/` — rutas de Next.js (App Router).
- `src/components/` — componentes de UI, incluido `src/components/inbox/message-composer.tsx` (compositor de mensajes del inbox).
- `src/hooks/`, `src/lib/`, `src/types/`, `src/i18n/`.
- `supabase/migrations/` — esquema de base de datos; `supabase/ci/`.
- `android/` — proyecto Capacitor para la app Android.

## Comandos comprobados
- Instalar: `npm install`
- Ejecutar (dev): `npm run dev`
- Formatear: `npm run format` (o `npm run format:check` solo para verificar)
- Analizar: `npm run lint` (eslint) / `npm run typecheck` (`tsc --noEmit`)
- Probar: `npm test` (vitest run)
- Compilar: `npm run build` — en el entorno de nube de Claude esto falla solo en el prerender estático de `/reset-password` por falta de variables reales de Supabase (`.env.local` real); no es un problema del código. En la máquina de Jose (con `.env.local` real) es la build autoritativa.

## Reglas específicas
- Push a GitHub y despliegues a producción: hacerlos desde la máquina de Jose (con credenciales propias), nunca intentar `git push` desde un entorno de nube sin esas credenciales.
- No enviar mensajes reales de WhatsApp ni activar automatizaciones externas sin autorización explícita de Jose.
- Proteger tokens, claves de WhatsApp Business API y datos de conversaciones reales; nunca incluirlos en código, logs o capturas.
- Existe una cuenta de demostración (negocio ficticio "Panadería La Espiga") usada para generar tutoriales y capturas — nunca mezclar esos datos de prueba con la cuenta real de Jose, ni usar datos reales de clientes para demos o tutoriales.
- Cambios de layout/UI deben verificarse visualmente (capturas o mockup estático) cuando no se pueda probar en una conversación real.

## Estado y continuidad
Consultar `docs/AI_WORKLOG.md`.
