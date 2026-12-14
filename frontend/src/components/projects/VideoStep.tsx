import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowRight,
  FileVideo,
  FolderOpen,
  LoaderCircle,
  Trash2,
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
  const [uploadLabel, setUploadLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const clips = project.clips ?? [];
  const video = project.video;
  const uploading = progress !== null;
  const jobsQuery = useProjectJobs(project.id);
  const jobActive = (jobsQuery.data ?? []).some(
    (job) => job.status === "running" || job.status === "queued",
  );
  const replaceBlocked = uploading || jobActive;
  const totalClipMs = clips.reduce((sum, clip) => sum + clip.durationMs, 0);

  const uploadFiles = async (files: File[]) => {
    const mp4s = files.filter(
      (file) =>
        file.type === "video/mp4" || file.name.toLowerCase().endsWith(".mp4"),
    );
    if (mp4s.length === 0) {
      setError("Pilih file MP4. Format lain belum didukung.");
      return;
    }
    setError(null);
    try {
      let current = project;
      for (let i = 0; i < mp4s.length; i += 1) {
        const file = mp4s[i];
        setUploadLabel(
          mp4s.length > 1
            ? `Mengunggah klip ${i + 1} dari ${mp4s.length}: ${file.name}`
            : `Mengunggah: ${file.name}`,
        );
        setProgress(0);
        current = await api.uploadClip(project.id, file, undefined, (percent) =>
          setProgress(percent),
        );
        queryClient.setQueryData(["projects", project.id], current);
      }
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      notify(
        mp4s.length > 1
          ? `${mp4s.length} klip berhasil ditambahkan.`
          : "Video sumber berhasil disiapkan.",
        "success",
      );
    } catch (uploadError) {
      setError(
        uploadError instanceof ApiError
          ? uploadError.message
          : "Video gagal diunggah. Coba lagi.",
      );
    } finally {
      setProgress(null);
      setUploadLabel(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const deleteClip = async (clipId: string) => {
    if (replaceBlocked) return;
    setError(null);
    try {
      const updated = await api.deleteClip(project.id, clipId);
      queryClient.setQueryData(["projects", project.id], updated);
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      notify("Klip dihapus dari proyek.", "success");
    } catch (deleteError) {
      setError(
        deleteError instanceof ApiError
          ? deleteError.message
          : "Klip gagal dihapus. Coba lagi.",
      );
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
            Tambahkan satu atau beberapa MP4. Urutan, transisi, dan efeknya
            diatur nanti di timeline editor — file tetap tersimpan lokal di
            folder proyek.
          </p>
        </div>
        <Badge tone="info">MP4 · Maks. 3 menit per klip</Badge>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="video/mp4,.mp4"
        multiple
        hidden
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          if (files.length) void uploadFiles(files);
        }}
      />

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
          const files = Array.from(event.dataTransfer.files ?? []);
          if (files.length) void uploadFiles(files);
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
          <strong>
            {uploading
              ? "Menyiapkan video…"
              : clips.length
                ? "Tarik video lain ke sini"
                : "Tarik video ke sini"}
          </strong>
          <p>atau pilih satu atau beberapa file MP4 dari komputer</p>
          <Button
            variant="primary"
            onClick={openPicker}
            disabled={replaceBlocked}
            loading={uploading}
          >
            {uploading
              ? "Mengunggah…"
              : clips.length
                ? "Tambah klip"
                : "Pilih video"}
          </Button>
        </div>
      </div>

      {uploading && (
        <div className="upload-status">
          <div className="upload-status-head">
            <span>{uploadLabel ?? "Mengunggah dan memeriksa video…"}</span>
            <span className="mono">{progress}%</span>
          </div>
          <Progress value={progress ?? undefined} label="Progres unggah video" />
          <p className="hint">
            Setelah terunggah, durasi dan audio sumber diperiksa otomatis.
          </p>
        </div>
      )}

      {clips.length > 0 && (
        <>
          <span className="section-label">
            Klip proyek ({clips.length})
          </span>
          {clips.map((clip, index) => (
            <div className="file-row" key={clip.id}>
              {clip.posterUrl ? (
                <img
                  src={clip.posterUrl}
                  alt=""
                  style={{
                    width: 76,
                    height: 48,
                    objectFit: "cover",
                    borderRadius: 8,
                    border: "1px solid var(--line2)",
                    flexShrink: 0,
                  }}
                />
              ) : (
                <div className="file-mark">
                  <FileVideo size={19} />
                </div>
              )}
              <div className="file-info">
                <b title={clip.filename}>{clip.filename}</b>
                <small>
                  {clip.sizeBytes ? `${formatBytes(clip.sizeBytes)} · ` : ""}
                  {formatDurationShort(clip.durationMs)}
                  {clip.width && clip.height
                    ? ` · ${clip.width} × ${clip.height}`
                    : ""}
                </small>
              </div>
              <Badge tone="ok" dot>
                Klip {index + 1}
              </Badge>
              <Button
                variant="quiet"
                size="sm"
                icon={<Trash2 size={13} />}
                onClick={() => void deleteClip(clip.id)}
                disabled={replaceBlocked}
                aria-label={`Hapus klip ${clip.title}`}
                title="Hapus klip ini dari proyek"
              />
            </div>
          ))}
          <p className="hint">
            Urutan main diatur di timeline editor (tahap 4): seret klip untuk
            memindahkannya, lalu atur transisi dan efek per klip.
          </p>
        </>
      )}

      {error && (
        <div className="inline-alert" role="alert">
          <AlertCircle size={15} />
          <span>{error}</span>
        </div>
      )}

      {jobActive && (
        <div className="callout" role="status">
          Ada proses yang sedang berjalan untuk proyek ini. Mengubah klip
          dinonaktifkan sampai prosesnya selesai atau dibatalkan.
        </div>
      )}

      <span className="section-label">Ringkasan sumber</span>
      <div className="meta-grid">
        <div className="meta">
          <small>Jumlah klip</small>
          <b className="mono">{clips.length || "—"}</b>
        </div>
        <div className="meta">
          <small>Total durasi klip</small>
          <b className="mono">
            {clips.length ? formatDurationShort(totalClipMs) : "—"}
          </b>
        </div>
        <div className="meta">
          <small>Rasio klip pertama</small>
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
                ? `Ada · ${(video.audioCodec || "").toUpperCase()}`
                : "Tidak ada audio"
              : "—"}
          </b>
        </div>
        <div className="meta">
          <small>Dimensi klip pertama</small>
          <b className="mono">
            {video ? `${video.width} × ${video.height}` : "—"}
          </b>
        </div>
        <div className="meta">
          <small>Frame rate</small>
          <b className="mono">{video ? `${video.fps} fps` : "—"}</b>
        </div>
      </div>

      <div className="callout">
        Video tidak dikirim ke layanan AI. Di editor, total durasi tetap
        mengikuti voiceover: kalau klip habis sebelum VO selesai, frame
        terakhir ditahan atau video diulang sesuai pengaturanmu.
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
          disabled={clips.length === 0}
          onClick={onNext}
          icon={<ArrowRight size={14} />}
        >
          Selanjutnya: Naskah
        </Button>
      </div>

    </div>
  );
};
