import React, { useState } from 'react';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { ADMIN_NAV_ITEMS } from '@/components/admin/adminNav';

// Menu lateral del admin para las paginas que viven en su propia ruta
// (Negocios, Origen, Estadisticas, Codigos, No-shows, Dividir evento). Es el
// mismo menu y el mismo estilo del panel principal (app/admin/index.web.tsx),
// para que desde cualquier pagina se pueda saltar a otra pestana sin tener
// que volver atras. Las pestanas que son vistas del panel principal abren
// /admin?vista=<key>.
export const ADMIN_SHELL_CSS = `
        html, body { height: 100%; margin: 0; padding: 0; overflow: hidden; }

        /* SIDEBAR — always position:fixed, independent of any parent */
        .nospi-sidebar {
          position: fixed;
          top: 0; left: 0;
          width: 240px;
          height: 100%;
          background: #6B0F3A;
          display: flex;
          flex-direction: column;
          z-index: 400;
          box-shadow: 4px 0 24px rgba(0,0,0,0.28);
          transition: transform 0.26s cubic-bezier(.4,0,.2,1);
        }
        .nospi-sidebar-hdr {
          display: flex; align-items: center; gap: 12px;
          padding: 28px 20px 22px;
          border-bottom: 1px solid rgba(255,255,255,0.12);
          flex-shrink: 0;
        }
        .nospi-logo {
          width: 42px; height: 42px; border-radius: 12px;
          background: rgba(255,255,255,0.18);
          display: flex; align-items: center; justify-content: center;
          font-size: 22px; font-weight: 700; color: #fff; flex-shrink: 0;
        }
        .nospi-brand { display: flex; flex-direction: column; }
        .nospi-brand-name { font-size: 15px; font-weight: 700; color: #fff; letter-spacing: 3px; }
        .nospi-brand-sub  { font-size: 10px; color: rgba(255,255,255,0.5); letter-spacing: 1.5px; margin-top: 2px; }
        .nospi-nav { flex: 1; padding: 12px 10px; overflow-y: auto; }
        .nospi-nav-btn {
          display: flex; align-items: center; gap: 12px;
          width: 100%; padding: 12px 14px; border-radius: 10px; margin-bottom: 4px;
          background: transparent; border: none; cursor: pointer;
          position: relative; text-align: left; transition: background 0.15s;
          -webkit-tap-highlight-color: transparent;
        }
        .nospi-nav-btn:hover  { background: rgba(255,255,255,0.10); }
        .nospi-nav-btn.active { background: rgba(255,255,255,0.18); }
        .nospi-nav-icon  { font-size: 17px; width: 22px; text-align: center; flex-shrink: 0; }
        .nospi-nav-label { font-size: 14px; font-weight: 600; color: rgba(255,255,255,0.65); flex: 1; }
        .nospi-nav-btn.active .nospi-nav-label { color: #fff; }
        .nospi-nav-dot {
          position: absolute; right: 0; top: 50%; transform: translateY(-50%);
          width: 3px; height: 22px; border-radius: 2px; background: #FF6B9D;
        }
        .nospi-sidebar-ftr {
          padding: 14px 20px; border-top: 1px solid rgba(255,255,255,0.10);
          font-size: 11px; color: rgba(255,255,255,0.3); text-align: center; flex-shrink: 0;
        }

        /* OVERLAY — behind sidebar, above content */
        .nospi-overlay {
          display: none; position: fixed; inset: 0;
          background: rgba(0,0,0,0.55); z-index: 300;
        }
        .nospi-overlay.show { display: block; }

        /* MAIN CONTENT — offset by sidebar width on desktop */
        .nospi-main {
          position: fixed;
          top: 0; left: 240px; right: 0; bottom: 0;
          display: flex; flex-direction: column;
          background: #F3E8FF;
          z-index: 1;
        }
        .nospi-mobile-hdr {
          display: none; flex-direction: row;
          align-items: center; justify-content: space-between;
          background: #6B0F3A; padding: 13px 16px; flex-shrink: 0;
          box-shadow: 0 2px 10px rgba(0,0,0,0.25);
        }
        .nospi-burger {
          width: 40px; height: 40px; border-radius: 8px;
          background: rgba(255,255,255,0.15); border: none;
          font-size: 20px; color: #fff; cursor: pointer;
          -webkit-tap-highlight-color: transparent;
        }
        .nospi-mobile-title { font-size: 15px; font-weight: 700; color: #fff; letter-spacing: 2.5px; }
        .nospi-content {
          flex: 1; overflow-y: auto; overflow-x: hidden;
          -webkit-overflow-scrolling: touch;
        }
        .nospi-content-inner {
          padding: 24px; max-width: 1400px;
          margin: 0 auto; width: 100%; box-sizing: border-box;
        }

        /* MOBILE */
        @media (max-width: 767px) {
          .nospi-sidebar { transform: translateX(-240px); }
          .nospi-sidebar.open { transform: translateX(0); }
          .nospi-main { left: 0; }
          .nospi-mobile-hdr { display: flex; }
        }
`;

export default function AdminShell({ active, children }: { active: string; children: React.ReactNode }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);

  const ir = (key: string, paginaAparte?: boolean) => {
    setAbierto(false);
    if (key === active) return;
    if (paginaAparte) router.replace(`/admin/${key}` as any);
    else router.replace({ pathname: '/admin', params: { vista: key } } as any);
  };

  const salir = async () => {
    await supabase.auth.signOut({ scope: 'local' });
    router.replace('/admin' as any);
  };

  const btnPie: React.CSSProperties = {
    margin: '0 12px 12px', padding: '10px 14px', borderRadius: 10,
    background: 'rgba(255,255,255,0.10)', border: 'none', color: '#fff',
    fontSize: 13, fontWeight: 600, cursor: 'pointer', textAlign: 'left',
  };

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: ADMIN_SHELL_CSS }} />
      <div className={`nospi-overlay${abierto ? ' show' : ''}`} onClick={() => setAbierto(false)} />
      <div className={`nospi-sidebar${abierto ? ' open' : ''}`}>
        <div className="nospi-sidebar-hdr">
          <div className="nospi-logo">N</div>
          <div className="nospi-brand">
            <span className="nospi-brand-name">NOSPI</span>
            <span className="nospi-brand-sub">Admin Panel</span>
          </div>
        </div>
        <div className="nospi-nav">
          {ADMIN_NAV_ITEMS.map((item) => (
            <button
              key={item.key}
              className={`nospi-nav-btn${active === item.key ? ' active' : ''}`}
              onClick={() => ir(item.key, item.paginaAparte)}
            >
              <span className="nospi-nav-icon">{item.icon}</span>
              <span className="nospi-nav-label">{item.label}</span>
              {active === item.key && <div className="nospi-nav-dot" />}
            </button>
          ))}
        </div>
        <button onClick={salir} style={btnPie}>🚪 Cerrar sesión</button>
        <div className="nospi-sidebar-ftr">Nospi © 2025</div>
      </div>
      <div className="nospi-main">
        <div className="nospi-mobile-hdr">
          <button className="nospi-burger" onClick={() => setAbierto((p) => !p)}>{abierto ? '✕' : '☰'}</button>
          <span className="nospi-mobile-title">NOSPI Admin</span>
          <span style={{ width: 40 }} />
        </div>
        {/* El contenido maneja su propio scroll (ScrollView o div con overflow). */}
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          {children}
        </div>
      </div>
    </>
  );
}
