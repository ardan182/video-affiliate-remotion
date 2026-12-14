import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Film,
  FolderSearch,
  Plus,
  Search,
} from "lucide-react";
import { useProjects, useSettings } from "../lib/queries";
import {
  formatBytes,
  formatDate,
  formatDurationShort,
  getProjectStatus,
  orientationLabel,
} from "../lib/format";
import type { Project } from "../lib/types";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Spinner } from "../components/ui/Progress";
import { NewProjectDialog } from "../components/projects/NewProjectDialog";

const ProjectCard = ({ project }: { project: Project }) => {
  const status = getProjectStatus(project);
  const video = project.video;
  const totalRenders = project.renders.length;

  return (
    <Link className="project-card" to={`/projects/${project.id}`}>
      <div className="project-thumb">
        {video?.posterUrl ? (
          <img src={video.posterUrl} alt="" loading="lazy" />
        ) : (
          <div className="project-thumb-empty">
            <Film size={26} />
            <span>{project.missing ? "Folder tidak ditemukan" : "Belum ada video"}</span>
          </div>
        )}

        <span className="project-thumb-status">
          <Badge tone={status.tone} dot>
            {status.label}
          </Badge>
        </span>

        {video && (
          <span className="project-thumb-duration mono">
            {formatDurationShort(video.durationMs)}
          </span>
        )}

        {project.missing && (
          <span className="project-thumb-overlay">
            <FolderSearch size={18} />
            Folder proyek tidak ditemukan di disk
          </span>
        )}
      </div>

      <div className="project-card-body">
        <div className="project-card-title">
          <h2>{project.name}</h2>
          <ArrowRight size={15} aria-hidden="true" />
        </div>

        <p className="project-card-meta">
          {video
            ? `${orientationLabel(video.width, video.height)} · ${video.width} × ${video.height} · ${formatBytes(video.sizeBytes)}`
            : "Tambahkan video MP4 untuk mulai"}
        </p>

        <div className="project-card-steps">
          <span className={project.hasScript ? "is-done" : ""}>
            <i /> Naskah
          </span>
          <span className={project.hasVoice ? "is-done" : ""}>
            <i /> VO
          </span>
          <span className={project.hasCaptions ? "is-done" : ""}>
            <i /> Caption
          </span>
          <span className={totalRenders > 0 ? "is-done" : ""}>
            <i /> Render
          </span>
        </div>

        <p className="project-card-updated">
          Diperbarui {formatDate(project.updatedAt)}
        </p>
      </div>
    </Link>
  );
};

export const HomePage = () => {
  const projects = useProjects();
  const settings = useSettings();
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    const list = projects.data ?? [];
    const needle = search.trim().toLowerCase();
    if (!needle) return list;
    return list.filter(
      (project) =>
        project.name.toLowerCase().includes(needle) ||
        project.folderPath.toLowerCase().includes(needle),
    );
  }, [projects.data, search]);

  const count = projects.data?.length ?? 0;

  return (
    <div className="home">
      <div className="heading-row">
        <div>
          <div className="kicker">RUANG KERJA LOKAL</div>
          <h1>Proyek video affiliate</h1>
          <p>
            Mulai dari MP4 produk, lalu susun naskah, voiceover, caption, dan hasil
            akhirnya dalam satu tempat.
          </p>
        </div>
        <div className="heading-actions">
          <Button
            variant="primary"
            size="md"
            icon={<Plus size={15} />}
            onClick={() => setCreating(true)}
          >
            Proyek baru
          </Button>
        </div>
      </div>

      {count > 0 && (
        <div className="toolbar">
          <label className="search-box">
            <Search size={15} aria-hidden="true" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari nama proyek atau folder…"
              aria-label="Cari proyek"
            />
          </label>
          <span className="toolbar-note mono">
            {filtered.length} / {count} proyek
          </span>
        </div>
      )}

      {projects.isLoading && (
        <div className="panel-state">
          <Spinner label="Memuat proyek…" />
        </div>
      )}

      {projects.isError && (
        <div className="panel-state is-error">
          <p>
            Daftar proyek tidak dapat dimuat. Pastikan layanan lokal berjalan, lalu
            coba lagi.
          </p>
          <Button variant="secondary" onClick={() => void projects.refetch()}>
            Coba lagi
          </Button>
        </div>
      )}

      {!projects.isLoading && !projects.isError && (
        <>
          {count === 0 ? (
            <section className="empty-projects">
              <div className="empty-art" aria-hidden="true">
                <Film size={34} />
              </div>
              <h2>Belum ada proyek</h2>
              <p>
                Buat proyek pertama, lalu pilih video MP4 dari Google Flow atau
                hasil rekamanmu. Semua file tetap tersimpan di komputermu.
              </p>
              <Button
                variant="primary"
                icon={<Plus size={15} />}
                onClick={() => setCreating(true)}
              >
                Buat proyek pertama
              </Button>
            </section>
          ) : (
            <div className="projects-grid">
              {filtered.map((project) => (
                <ProjectCard key={project.id} project={project} />
              ))}

              <button
                type="button"
                className="new-project-tile"
                onClick={() => setCreating(true)}
              >
                <span className="new-project-icon">
                  <Plus size={22} />
                </span>
                <strong>Proyek baru</strong>
                <small>Mulai dari video produk lain</small>
              </button>
            </div>
          )}

          {count > 0 && filtered.length === 0 && (
            <div className="panel-state">
              <p>Tidak ada proyek yang cocok dengan pencarian “{search}”.</p>
              <Button variant="quiet" onClick={() => setSearch("")}>
                Hapus pencarian
              </Button>
            </div>
          )}
        </>
      )}

      <div className="home-footer-note">
        <span>
          Folder proyek:{" "}
          <b className="mono" title={settings.data?.projectsRoot}>
            {settings.data?.projectsRoot ?? "memuat…"}
          </b>
        </span>
        <Link to="/settings">Ubah lokasi</Link>
      </div>

      <NewProjectDialog open={creating} onClose={() => setCreating(false)} />
    </div>
  );
};
