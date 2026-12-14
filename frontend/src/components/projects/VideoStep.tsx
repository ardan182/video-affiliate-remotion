import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowRight,
  FileVideo,
  FolderOpen,
  LoaderCircle,
  Upload,
} from "lucide-react";
import { api, ApiError } from "../../lib/api";
import {
  formatBytes,
  formatDurationShort,
  orientationLabel,
  ratioLabel,
} from "../../lib/format";
import { useProjectJobs } from "../../lib/queries";
import type { Project } from "../../lib/types";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Progress } from "../ui/Progress";
import { useToast } from "../ui/toast-context";

export const VideoStep = ({
  project,
  onNext,
}: {
  project: Project;
  onNext: () => void;
}) => {
  const queryClient = useQueryClient();
  const notify = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const video = project.video;
  const uploading = progress !== null;
  const jobsQuery = useProjectJobs(project.id);
  const jobActive = (jobsQuery.data ?? []).some(
    (job) => job.status === "running" || job.status === "queued",
  );
  const replaceBlocked = uploading || jobActive;

  const upload = async (file: File) => {
    const isMp4 =
      file.type === "video/mp4" || file.name.toLowerCase().endsWith(".mp4");
    if (!isMp4) {
      setError("Pilih file MP4. Format lain belum didukung.");
      return;
    }
    setError(null);
    setProgress(0);
    try {
      const updated = await api.uploadVideo(project.id, file, setProgress);
      queryClient.setQueryData(["projects", project.id], updated);
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      notify("Video sumber berhasil disiapkan.", "success");
    } catch (uploadError) {
      setError(
        uploadError instanceof ApiError
          ? uploadError.message
          : "Video gagal diunggah. Coba lagi.",
      );
    } finally {
      setProgress(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const openPicker = () => {
    if (!replaceBlocked) inputRef.current?.click();
  };

  return (
    <div className="stage">
      <div className="card-head">
        <div>
          <h2>1. Pilih video produk</h2>
          <p>
            MP4 dari Google Flow tetap tersimpan di folder proyek lokal. Kami hanya
            membaca durasi, dimensi, dan audio.
          </p>
        </div>
        <Badge tone="info">MP4 · Maks. 3 menit</Badge>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="video/mp4,.mp4"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void upload(file);
        }}
      />

      {!video && (
        <div
          className={`drop-zone ${dragging ? "is-dragging" : ""} ${uploading ? "is-busy" : ""}`.trim()}
          onDragOver={(event) => {
            event.preventDefault();
            if (!replaceBlocked) setDragging(true);
          }}
          onDragLeave={(event) => {
            event.preventDefault();
            setDragging(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            if (replaceBlocked) return;
            const file = event.dataTransfer.files?.[0];
            if (file) void upload(file);
          }}
        >
          <div className="drop-inner">
            <div className="upload-icon">
              {uploading ? (
                <LoaderCircle size={20} className="spin" />
              ) : (
                <Upload size={20} />
              )}
            </div>
            <strong>{uploading ? "Menyiapkan video…" : "Tarik video ke sini"}</strong>
            <p>atau pilih file MP4 dari komputer</p>
            <Button
              variant="primary"
              onClick={openPicker}
              disabled={replaceBlocked}
              loading={uploading}
            >
              {uploading ? "Mengunggah…" : "Pilih video"}
            </Button>
          </div>
        </div>
      )}

      {uploading && (
        <div className="upload-status">
          <div className="upload-status-head">
            <span>Mengunggah dan memeriksa video…</span>
            <span className="mono">{progress}%</span>
          </div>
          <Progress value={progress ?? undefined} label="Progres unggah video" />
          <p className="hint">
            Setelah terunggah, durasi dan audio sumber diperiksa otomatis.
          </p>
        </div>
      )}

      {video && (
        <div className="file-row">
          <div className="file-mark">
            <FileVideo size={19} />
          </div>
          <div className="file-info">
            <b title={video.filename}>{video.filename}</b>
            <small>
              {formatBytes(video.sizeBytes)} · {formatDurationShort(video.durationMs)}{" "}
              · {video.width} × {video.height}
            </small>
          </div>
          <Badge tone="ok" dot>
            Siap
          </Badge>
          <Button
            variant="quiet"
            size="sm"
            onClick={openPicker}
            disabled={replaceBlocked}
          >
            Ganti
          </Button>
        </div>
      )}

      {error && (
        <div className="inline-alert" role="alert">
          <AlertCircle size={15} />
          <span>{error}</span>
        </div>
      )}

      {jobActive && (
        <div className="callout" role="status">
          Ada proses yang sedang berjalan untuk proyek ini. Ganti video
          dinonaktifkan sampai prosesnya selesai atau dibatalkan.
        </div>
      )}

      <span className="section-label">Ringkasan sumber</span>
      <div className="meta-grid">
        <div className="meta">
          <small>Durasi</small>
          <b className="mono">
            {video ? formatDurationShort(video.durationMs) : "—"}
          </b>
        </div>
        <div className="meta">
          <small>Rasio</small>
          <b>
            {video
              ? `${ratioLabel(video.width, video.height)} · ${orientationLabel(video.width, video.height)}`
              : "—"}
          </b>
        </div>
        <div className="meta">
          <small>Audio sumber</small>
          <b>
            {video
              ? video.hasAudio
                ? `Ada · ${video.audioCodec.toUpperCase()}`
                : "Tidak ada audio"
              : "—"}
          </b>
        </div>
        <div className="meta">
          <small>Dimensi</small>
          <b className="mono">
            {video ? `${video.width} × ${video.height}` : "—"}
          </b>
        </div>
        <div className="meta">
          <small>Ukuran file</small>
          <b className="mono">{video ? formatBytes(video.sizeBytes) : "—"}</b>
        </div>
        <div className="meta">
          <small>Frame rate</small>
          <b className="mono">{video ? `${video.fps} fps` : "—"}</b>
        </div>
      </div>

      <div className="callout">
        Video tidak dikirim ke layanan AI. Kalau VO nanti lebih panjang dari footage,
        kamu bisa memilih untuk mengulang video atau menahan frame terakhir.
      </div>

      <div className="folder-line">
        <FolderOpen size={14} aria-hidden="true" />
        <span>Folder proyek</span>
        <b className="mono" title={project.folderPath}>
          {project.folderPath}
        </b>
      </div>

      <div className="footer-actions">
        <span className="footnote">Perubahan proyek disimpan otomatis.</span>
        <Button
          variant="primary"
          disabled={!video}
          onClick={onNext}
          icon={<ArrowRight size={14} />}
        >
          Selanjutnya: Naskah
        </Button>
      </div>
    </div>
  );
};
