import React from 'react';

// En la app nativa las pantallas del admin usan el encabezado del Stack con
// flecha de volver; el menu lateral es solo de la version web
// (AdminShell.web.tsx). Aqui solo se pinta el contenido.
export default function AdminShell({ children }: { active: string; children: React.ReactNode }) {
  return <>{children}</>;
}
