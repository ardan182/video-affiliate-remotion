import { Link, Outlet, useLocation } from "react-router-dom";
import { Settings } from "lucide-react";
import { useHealth } from "../lib/queries";

const crumbFor = (pathname: string): string => {
  if (pathname.startsWith("/settings")) return "Pengaturan";
  if (pathname.startsWith("/projects/")) return "Proyek video";
  return "Semua proyek";
};

export const AppShell = () => {
  const location = useLocation();
  const health = useHealth();

  const status = health.isLoading
    ? { label: "Menghubungkan layanan lokal…", tone: "pending" }
    : health.isError
      ? { label: "Layanan lokal belum aktif", tone: "bad" }
      : health.data?.status === "ok"
        ? { label: "Tersambung · data tersimpan lokal", tone: "ok" }
        : { label: "Sebagian layanan perlu diperiksa", tone: "warn" };

  return (
    <div className="app">
      <header className="topbar">
        <Link className="logo" to="/" aria-label="Affiliate Video Studio, ke beranda">
          <span className="logo-mark">AV</span>
          <span className="logo-name">
            Affiliate Video Studio
            <small>Workflow video affiliate</small>
          </span>
        </Link>

        <div className="crumb" aria-label="Lokasi halaman">
          Beranda <span aria-hidden="true">›</span>{" "}
          <b>{crumbFor(location.pathname)}</b>
        </div>

        <div className="grow" />

        <div className={`save-status tone-${status.tone}`}>
          <i aria-hidden="true" />
          {status.label}
        </div>

        <Link
          to="/settings"
          className="icon-btn"
          aria-label="Buka pengaturan"
          title="Pengaturan"
        >
          <Settings size={16} />
        </Link>

        <span className="avatar" aria-hidden="true">
          AV
        </span>
      </header>

      <main className="page">
        <Outlet />
      </main>

      <footer className="app-footer">
        <span>Semua video, audio, dan caption tetap di komputermu.</span>
        <span className="mono">localhost · v0.1</span>
      </footer>
    </div>
  );
};
