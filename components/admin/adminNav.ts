// Pestanas del menu lateral del admin (web). Una sola lista para el panel
// principal (app/admin/index.web.tsx) y para las paginas aparte (Negocios,
// Origen, Estadisticas, Codigos, No-shows, Dividir), asi el menu nunca se
// desincroniza entre pantallas.
//
// paginaAparte: la pestana es una ruta propia (/admin/<key>) y no una vista
// dentro del panel principal.
export type AdminNavItem = { key: string; icon: string; label: string; paginaAparte?: boolean };

export const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  { key: 'dashboard',      icon: '📊', label: 'Dashboard' },
  { key: 'events',         icon: '🎉', label: 'Eventos' },
  { key: 'users',          icon: '👤', label: 'Usuarios' },
  { key: 'questions',      icon: '❓', label: 'Preguntas' },
  { key: 'realtime',       icon: '🔴', label: 'En Vivo' },
  { key: 'reconciliation', icon: '🔄', label: 'Reconciliación' },
  { key: 'subscriptions',  icon: '👑', label: 'Suscripciones' },
  { key: 'promo-codes',    icon: '🎟️', label: 'Códigos', paginaAparte: true },
  { key: 'stats',          icon: '📊', label: 'Estadísticas', paginaAparte: true },
  { key: 'origen',         icon: '🎯', label: 'Origen', paginaAparte: true },
  { key: 'negocios',       icon: '🏪', label: 'Negocios', paginaAparte: true },
  { key: 'no-shows',       icon: '🚫', label: 'No-shows', paginaAparte: true },
  { key: 'moderation',     icon: '💬', label: 'Comunicación' },
  { key: 'config',         icon: '⚙️', label: 'Config' },
];
