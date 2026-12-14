import { lazy, Suspense, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  FolderOpen,
  FolderSearch,
  Image as ImageIcon,
  Settings2,
} from "lucide-react";
import { api, ApiError } from "../lib/api";
import { useProject } from "../lib/queries";
import {
  formatDurationShort,
  orientationLabel,
  ratioLabel,
} from "../lib/format";
import { Badge } from "../components/ui/Badge";
import { Button, IconButton } from "../components/ui/Button";
import { Spinner } from "../components/ui/Progress";
import { useToast } from "../components/ui/toast-context";
const EditorStep = lazy(async () => {
  const module = await import("../components/projects/EditorStep");
  return { default: module.EditorStep };
});
import { ScriptStep } from "../components/projects/ScriptStep";
import { VoiceStep } from "../components/projects/VoiceStep";
import { VideoStep } from "../components/projects/VideoStep";
import { ManageProjectDialog } from "../components/projects/ManageProjectDialog";

const STEPS = [
  {
    label: "Video",
    title: "Pilih video produk",
    description: "Unggah MP4 sumber dan periksa metadata dasarnya.",
  },
  {
    label: "Naskah",
    title: "Siapkan naskah",
    description:
      "Tulis, tempel, atau buat draft naskah dengan Gemini berdasarkan produkmu.",
  },
  {
    label: "VO & Caption",
    title: "Buat voiceover dan caption",
    description:
      "Buat VO dengan penyedia pilihanmu, lalu transkripsi lokal dengan Whisper.",
  },
  {
    label: "Editor",
    title: "Atur komposisi dan render",
    description:
      "Pilih preset, atur audio dan overlay, lalu render MP4 final beserta SRT.",
  },
];

export const ProjectPage = () => {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const notify = useToast();
  const project = useProject(projectId);
  const [step, setStep] = useState(0);
  const [managing, setManaging] = useState(false);

  if (project.isLoading) {
    return (
      <div className="panel-state">
        <Spinner label="Membuka proyek…" />
      </div>
    );
  }

  if (project.isError || !project.data) {
    const message =
      project.error instanceof ApiError
        ? project.error.message
        : "Proyek tidak dapat dibuka.";
    return (
      <div className="panel-state is-error">
        <AlertCircle size={22} />
        <h2>Proyek tidak ditemukan</h2>
        <p>{message}</p>
        <Link className="btn btn-secondary btn-md" to="/">
          <ArrowLeft size={14} /> Kembali ke daftar proyek
        </Link>
      </div>
    );
  }

  const current = project.data;
  const video = current.video;
  const done = [
    Boolean(video),
    current.hasScript,
    current.hasVoice && current.hasCaptions,
    current.renders.length > 0,
  ];
  const stepInfo = STEPS[step] ?? STEPS[0];

  const openFolder = async () => {
    try {
      await api.openFolder(current.id);
    } catch (error) {
      notify(
        error instanceof ApiError
          ? error.message
          : "Folder proyek tidak dapat dibuka.",
        "error",
      );
    }
  };

  return (
    <div className="project-page">
      <div className="heading-row">
        <div className="heading-main">
          <Link className="back-link" to="/">
            <ArrowLeft size={13} /> Semua proyek
          </Link>
          <div className="kicker">PROYEK AKTIF</div>
          <h1>{current.name}</h1>
          <p className="heading-path mono" title={current.folderPath}>
            {current.folderPath}
          </p>
        </div>
        <div className="heading-actions">
          <Button
            variant="secondary"
            icon={<FolderOpen size={15} />}
            onClick={() => void openFolder()}
          >
            Buka folder
          </Button>
          <IconButton label="Kelola proyek" onClick={() => setManaging(true)}>
            <Settings2 size={16} />
          </IconButton>
        </div>
      </div>

      <div className="stepper-row">
        <nav className="stepper" aria-label="Tahapan proyek">
          {STEPS.map((item, index) => {
            const active = index === step;
            return (
              <span className="step-wrap" key={item.label}>
                <button
                  type="button"
                  className={`step ${active ? "is-active" : ""} ${done[index] && !active ? "is-done" : ""}`.trim()}
                  aria-current={active ? "step" : undefined}
                  onClick={() => setStep(index)}
                >
                  <span className="step-no">
                    {done[index] && !active ? <Check size={11} /> : index + 1}
                  </span>
                  <span className="step-label">{item.label}</span>
                </button>
                {index < STEPS.length - 1 && <span className="step-line" />}
              </span>
            );
          })}
        </nav>
        <span className="stepper-note">
          Tahap {step + 1} dari {STEPS.length}
        </span>
      </div>

      {current.missing && (
        <div className="missing-banner" role="alert">
          <FolderSearch size={18} />
          <div>
            <b>Folder proyek tidak ditemukan</b>
            <span>
              Kembalikan folder ke lokasi semula, atau kelola proyek untuk
              memindahkan atau menghapusnya dari daftar.
            </span>
          </div>
          <Button variant="secondary" size="sm" onClick={() => setManaging(true)}>
            Kelola
          </Button>
        </div>
      )}

      <div className={`workspace-layout ${step === 3 ? "is-editor" : ""}`.trim()}>
        <section className="card content-card">
          {step === 0 ? (
            <VideoStep project={current} onNext={() => setStep(1)} />
          ) : step === 1 ? (
            <ScriptStep
              project={current}
              onPrev={() => setStep(0)}
              onNext={() => setStep(2)}
            />
          ) : step === 2 ? (
            <VoiceStep
              project={current}
              onPrev={() => setStep(1)}
              onNext={() => setStep(3)}
            />
          ) : (
            <Suspense
              fallback={
                <div className="panel-state">
                  <Spinner label="Memuat editor…" />
                </div>
              }
            >
              <EditorStep project={current} onPrev={() => setStep(2)} />
            </Suspense>
          )}
        </section>

        {step !== 3 && (
        <aside className="workspace-aside">
          <div className="card preview-card">
            <div className="preview-title">
              <b>Preview sumber</b>
              <span className="mono muted">
                {video ? "FOOTAGE" : "KOSONG"}
              </span>
            </div>

            <div className="monitor">
              {video?.posterUrl ? (
                <div
                  className={`frame ${video.height > video.width ? "is-portrait" : "is-landscape"}`}
                >
                  <img src={video.posterUrl} alt={`Pratinjau ${video.filename}`} />
                  <div className="frame-top">
                    <span>{video.filename}</span>
                    <span className="mono">{video.height}p</span>
                  </div>
                  <span className="frame-duration mono">
                    {formatDurationShort(video.durationMs)}
                  </span>
                </div>
              ) : (
                <div className="monitor-empty">
                  <ImageIcon size={26} />
                  <b>Belum ada footage</b>
                  <span>Pilih video MP4 untuk melihat pratinjau.</span>
                </div>
              )}
            </div>

            <div className="preview-meta">
              <span>
                {video
                  ? `${ratioLabel(video.width, video.height)} · ${orientationLabel(video.width, video.height)}`
                  : "Footage muncul setelah video dipilih"}
              </span>
              {video && (
                <b className="mono">
                  {video.width} × {video.height}
                </b>
              )}
            </div>

            <div className="right-actions">
              <Button
                variant="secondary"
                onClick={() => void openFolder()}
                icon={<FolderOpen size={14} />}
              >
                Buka folder
              </Button>
              <Button
                variant="quiet"
                onClick={() => setManaging(true)}
                icon={<Settings2 size={14} />}
              >
                Kelola
              </Button>
            </div>
          </div>

          <div className="history">
            <div className="history-title">
              <span>Hasil proyek</span>
              <Badge tone={current.renders.length > 0 ? "ok" : "neutral"}>
                {current.renders.length > 0
                  ? `${current.renders.length} render`
                  : "Belum ada"}
              </Badge>
            </div>
            <div className="history-row">
              <b>MP4 final</b>
              <span>Setelah render</span>
            </div>
            <div className="history-row">
              <b>Caption SRT</b>
              <span>Setelah render</span>
            </div>
            <div className="history-row">
              <b>Voiceover</b>
              <span>{current.hasVoice ? "Siap" : "Belum dibuat"}</span>
            </div>
            <div className="history-row">
              <b>Caption</b>
              <span>{current.hasCaptions ? "Siap" : "Belum dibuat"}</span>
            </div>
          </div>

          <div className="aside-note">
            Tahap aktif: <b>{stepInfo.label}</b>. Preview final dan render akan
            memakai komposisi yang sama.
          </div>
        </aside>
        )}
      </div>

      <ManageProjectDialog
        open={managing}
        project={current}
        onClose={() => setManaging(false)}
        onDeleted={() => {
          setManaging(false);
          navigate("/");
        }}
      />
    </div>
  );
};
