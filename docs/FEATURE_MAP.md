# VitaCora - Feature Map

> Supuesto: app web/PWA, usuario individual con pareja opcional, modelo freemium.

## Core Value

VitaCora ayuda a personas que quieren organizar su vida (trabajo, metas, finanzas, hábitos) a convertir su progreso diario en XP, niveles y logros, manteniendo motivación sostenida en una sola app.

## Feature Map

### Onboarding y Cuenta
- **Autenticación con email**: registro, inicio de sesión, recuperar contraseña, cerrar sesión — `[MVP]`; verificación de email — `[V2]`
- **Onboarding inicial**: elegir áreas activas (trabajo, educación, autocuidado, social, salud, finanzas) — `[MVP]`; definir primera meta y hábito — `[V2]`
- **Aislamiento de datos**: RLS por usuario en Supabase — `[MVP]`

### Core Loop (XP y Gamificación)
- **XP y niveles**: acumular XP por acciones, nivel y barra global, historial `xp_log` — `[MVP]`
- **Insignias**: predefinidas con desbloqueo automático — `[MVP]`; personalizables/rachas — `[Nice-to-have]`
- **Rachas**: streak diario/semanal por área — `[V2]`
- **Frases motivacionales** configurables — `[V2]`

### Dashboard
- **Resumen global**: nivel, XP total y por área, tareas de hoy, libros en progreso, gráfico de gastos — `[MVP]`
- **Planificador semanal**: vista de eventos y tareas — `[V2]`
- **Widgets configurables**: reordenar/ocultar tarjetas — `[Nice-to-have]`

### Trabajo
- **Kanban**: columnas `to_do`, `doing`, `done`, `to_review`; CRUD y drag & drop — `[MVP]`; filtros por proyecto/prioridad — `[V2]`
- **Proyectos**: CRUD y vinculación con tareas — `[MVP]`
- **Enlaces útiles**: CRUD — `[MVP]`; etiquetas/categorías — `[V2]`
- **Notas técnicas (`skills.md`)**: editor con guardado — `[MVP]`; render Markdown/búsqueda — `[V2]`

### Metas y Vida
- **Visión**: tablero embebido (Canva) — `[MVP]`; subida de imagen propia — `[V2]`
- **Libros**: CRUD, estado, progreso de páginas, XP al terminar — `[MVP]`; reseñas/notas — `[V2]`
- **Aprendizaje**: registro de temas con XP — `[MVP]`; cursos/rutas con progreso — `[V2]`
- **Álbum de recuerdos**: subida de fotos y grid — `[MVP]`; álbumes/etiquetas/exportación — `[V2]`
- **Calendario**: eventos y tareas con fecha, vista semanal — `[MVP]`; recordatorios — `[V2]`; Google Calendar — `[Nice-to-have]`
- **Experiencias de éxito**: registro con XP — `[MVP]`
- **Recompensas**: catálogo y canje con XP — `[MVP]`
- **Gastos**: CRUD, filtros por categoría/mes, gráfico — `[MVP]`; presupuestos y alertas — `[V2]`; importación CSV/banco — `[Nice-to-have]`

### Partner (Social)
- **Vinculación**: código de 6 caracteres, conectar/desconectar — `[MVP]`
- **Ideas de cita compartidas**: CRUD compartido, autor, marcar como hecha — `[MVP]`; picker aleatorio/ruleta — `[V2]`; wishlist y notificaciones — `[Nice-to-have]`

### Perfil
- **Progreso**: XP por área, nivel, insignias, actividad — `[MVP]`
- **Exportar PNG** — `[V2]`
- **Estadísticas avanzadas**: tendencias y comparativas — `[Nice-to-have]`

### Notificaciones
- **In-app**: toasts y campana con badge — `[MVP]`; alertas de tareas/eventos vencidos — `[V2]`
- **Push/email**: recordatorios — `[Nice-to-have]`

### Configuración y Privacidad
- **Cuenta**: nombre/avatar, cambiar contraseña — `[MVP]`; eliminar cuenta — `[V2]`
- **Idioma y zona horaria** — `[V2]`
- **Privacidad**: exportar datos, política de privacidad — `[V2]`
- **Tema claro** — `[Nice-to-have]`

### Monetización (freemium asumido)
- **Plan gratuito**: core loop y módulos actuales con límites básicos — `[MVP]`
- **Suscripción Pro**: límites ampliados, estadísticas avanzadas, partner sync — `[V2]`
- **Pagos**: Stripe web — `[V2]`
- **Facturación**: portal de cliente — `[Nice-to-have]`

## Dependencias Críticas

- XP, insignias, perfil y dashboard dependen de autenticación y RLS.
- El core loop depende de las reglas de XP en `src/lib/utils/xp.ts`.
- Partner depende de autenticación y metadata (`partner_code`, `partner_id`); las ideas compartidas dependen de la vinculación previa.
- Dashboard y perfil dependen de datos existentes en tareas, libros, gastos y `xp_log`.
- Planificador semanal, recordatorios y alertas dependen de calendario/tareas.
- Monetización depende de autenticación y de que existan funcionalidades premium; pagos dependen de suscripción Pro.
- Exportar PNG y estadísticas avanzadas dependen de perfil y `xp_log`.

## Diagrama

```mermaid
mindmap
  root((VitaCora))
    Cuenta
      Auth email
      Onboarding areas
      RLS
    Core Loop
      XP y niveles
      Insignias
      Rachas
      Frases
    Dashboard
      Resumen XP
      Tareas de hoy
      Libros activos
      Gastos por categoria
      Planificador semanal
    Trabajo
      Kanban
      Proyectos
      Enlaces
      skills.md
    Metas y Vida
      Vision
      Libros
      Aprendizaje
      Recuerdos
      Calendario
      Exitos
      Recompensas
      Gastos
    Partner
      Codigo 6 caracteres
      Ideas de cita
      Picker aleatorio
    Perfil
      XP por area
      Insignias
      Actividad
      Export PNG
    Notificaciones
      Toasts
      Campana
      Alertas vencidas
    Configuracion
      Cuenta
      Privacidad
      Idioma
    Monetizacion
      Gratis
      Pro
      Pagos
```
