import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Captions,
  Check,
  LoaderCircle,
  RefreshCw,
  TriangleAlert,
} from "lucide-react";
import { api, ApiError } from "../../lib/api";
import { formatClock } from "../../lib/format";
import {
  useHealth,
  useHydratedJobId,
  useJob,
  useSettings,
} from "../../lib/queries";
import type { Project } from "../../lib/types";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Input } from "../ui/Field";
import { Progress } from "../ui/Progress";
import { Segmented } from "../ui/Segmented";
import { useToast } from "../ui/toast-context";

const isActiveStatus = (status: string | undefined) =>
  status === "running" || status === "queued";

export const CaptionPanel = ({
  project,
  nowMs,
  onSeek,
  jobActive,
}: {
  project: Project;
  nowMs: number;
  onSeek: (ms: number) => void;
  jobActive: boolean;
}) => {
  const notify = useToast();
  const queryClient = useQueryClient();
  const settings = useSettings();
  const health = useHealth();

  const captions = project.captions;
  const hasVoice = Boolean(project.voice?.audioUrl);

  const [language, setLanguage] = useState<string>(() => {
    const configured = settings.data?.captionLanguage;
    if (configured === "id" || configured === "en" || configured === "auto") {
      return configured;
    }
    return project.script?.language ?? "id";
  });
  // Pulihkan caption yang masih berjalan / terakhir gagal setelah reload.
  const [captionJobId, setCaptionJobId] = useHydratedJobId(project.id, "whisper");
  const [startingCaption, setStartingCaption] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const initialTexts = useMemo(
    () => (captions?.cues ?? []).map((cue) => cue.text),
    [captions],
  );
  const [cueTexts, setCueTexts] = useState<string[]>(initialTexts);
  const [savedTexts, setSavedTexts] = useState<string[]>(initialTexts);
  const [savingCorrection, setSavingCorrection] = useState(false);
  const [correctionError, setCorrectionError] = useState<string | null>(null);

  const captionJobQuery = useJob(captionJobId);
  const captionJob = captionJobQuery.data;
  const captionBusy =
    isActiveStatus(captionJob?.status) || startingCaption || jobActive;

  const notifiedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!captionJob || notifiedRef.current.has(captionJob.id)) return;
    if (captionJob.status !== "succeeded" && captionJob.status !== "failed") return;
    notifiedRef.current.add(captionJob.id);
    if (captionJob.status === "succeeded") {
      notify(
        `Caption berhasil dibuat (${captionJob.output?.wordCount ?? ""} kata).`,
        "success",
      );
    }
    void queryClient.invalidateQueries({ queryKey: ["projects"] });
    void queryClient.invalidateQueries({ queryKey: ["projects", project.id] });
  }, [captionJob, notify, project.id, queryClient]);

  const modelName = captions?.model ?? settings.data?.whisperModel ?? "small";
  const modelNotDownloaded = (health.data?.checks["Model Whisper"]?.detail ?? "").includes(
    "belum diunduh",
  );

  const generate = async () => {
    setActionError(null);
    setStartingCaption(true);
    try {
      const created = await api.generateCaptions(project.id, language);
      setCaptionJobId(created.id);
      queryClient.setQueryData(["job", created.id], created);
    } catch (error) {
      setActionError(
        error instanceof ApiError
          ? error.message
          : "Pembuatan caption gagal dimulai. Coba lagi.",
      );
    } finally {
      setStartingCaption(false);
    }
  };

  const cancelCaption = async () => {
    if (!captionJobId) return;
    try {
      const updated = await api.cancelJob(captionJobId);
      queryClient.setQueryData(["job", captionJobId], updated);
    } catch (error) {
      notify(
        error instanceof ApiError ? error.message : "Pembatalan gagal dikirim.",
        "error",
      );
    }
  };

  const dirty = cueTexts.join("\n") !== savedTexts.join("\n");

  const saveCorrection = async () => {
    if (!captions) return;
    setCorrectionError(null);
    const words: string[] = [];
    for (let index = 0; index < captions.cues.length; index += 1) {
      const cue = captions.cues[index];
      const tokens = (cueTexts[index] ?? "").trim().split(/\s+/).filter(Boolean);
      if (tokens.length !== cue.wordIndexes.length) {
        setCorrectionError(
          `Baris ${index + 1} harus tetap ${cue.wordIndexes.length} kata agar timing cocok. Saat ini ${tokens.length} kata.`
        );
        return;
      }
      words.push(...tokens);
    }
    setSavingCorrection(true);
    try {
      const updated = await api.updateCaptionWords(project.id, words);
      queryClient.setQueryData(["projects", project.id], updated);
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      const saved = (updated.captions?.cues ?? []).map((cue) => cue.text);
      setSavedTexts(saved);
      setCueTexts(saved);
      notify("Koreksi caption tersimpan.", "success");
    } catch (error) {
      setCorrectionError(
        error instanceof ApiError
          ? error.message
          : "Koreksi caption gagal disimpan.",
      );
    } finally {
      setSavingCorrection(false);
    }
  };

  const activeCueIndex = captions
    ? captions.cues.findIndex(
        (cue) => nowMs >= cue.startMs && nowMs < cue.endMs,
      )
    : -1;
  const activeCue = activeCueIndex >= 0 ? captions?.cues[activeCueIndex] : undefined;
  const activeWordIndex = activeCue
    ? activeCue.wordIndexes.find((wordIndex) => {
        const word = captions?.words[wordIndex];
        return word && nowMs >= word.startMs && nowMs < word.endMs;
      }) ?? -1
    : -1;

  const lowConfidenceIn = (wordIndexes: number[]) =>
    (captions?.words ?? []).filter(
      (word, index) =>
        wordIndexes.includes(index) &&
        word.probability !== undefined &&
        word.probability < 0.6,
    ).length;

  return (
    <section className="caption-panel">
      <div className="caption-panel-head">
        <div>
          <h3>
            <Captions size={16} /> Caption · Whisper {modelName} (lokal)
          </h3>
          <p>
            Timing dibuat otomatis dari voiceover. Kamu boleh memperbaiki teksnya,
            tetapi timing tidak diubah manual.
          </p>
        </div>
        {captions ? (
          <Badge tone="ok" dot>
            Siap · {captions.language}
          </Badge>
        ) : (
          <Badge tone="neutral">Belum dibuat</Badge>
        )}
      </div>

      {!hasVoice && (
        <div className="callout">
          Buat voiceover dulu di atas. Caption hanya dibuat dari audio VO final agar
          selalu cocok dengan yang terdengar.
        </div>
      )}

      {hasVoice && !captions && (
        <>
          {modelNotDownloaded && (
            <div className="callout">
              Model Whisper {modelName} akan diunduh sekali pada pembuatan caption
              pertama (±466 MB untuk Small), lalu dipakai ulang untuk semua proyek.
              Prosesnya lokal di komputermu.
            </div>
          )}
          <div className="caption-controls">
            <div>
              <span className="section-label">Bahasa caption</span>
              <Segmented
                value={language}
                options={[
                  { value: "id", label: "Indonesia" },
                  { value: "en", label: "Inggris" },
                  { value: "auto", label: "Otomatis" },
                ]}
                onChange={setLanguage}
                ariaLabel="Bahasa caption"
              />
            </div>
            <Button
              variant="sun"
              loading={startingCaption}
              disabled={captionBusy}
              onClick={() => void generate()}
              icon={<Captions size={14} />}
            >
              Buat caption
            </Button>
          </div>
        </>
      )}

      {isActiveStatus(captionJob?.status) && (
        <div className="job-panel" role="status">
          <div className="job-panel-head">
            <span>
              <LoaderCircle size={14} className="spin" />{" "}
              {captionJob?.stage ?? "Membuat caption…"}
            </span>
            <Button variant="quiet" size="sm" onClick={() => void cancelCaption()}>
              Batalkan
            </Button>
          </div>
          <Progress value={undefined} label={captionJob?.stage ?? "Membuat caption"} />
          <p className="status-caption">
            {captionJob?.message ??
              "Whisper berjalan lokal; halaman tetap bisa dipakai untuk hal lain."}
          </p>
        </div>
      )}

      {actionError && (
        <div className="inline-alert" role="alert">
          <AlertCircle size={15} />
          <span>{actionError}</span>
        </div>
      )}
      {captionJob?.status === "failed" && captionJob.error && (
        <div className="inline-alert" role="alert">
          <AlertCircle size={15} />
          <span>{captionJob.error}</span>
          <Button
            variant="secondary"
            size="sm"
            disabled={captionBusy}
            onClick={() => void generate()}
            icon={<RefreshCw size={13} />}
          >
            Coba lagi
          </Button>
        </div>
      )}
      {captionJob?.status === "cancelled" && (
        <div className="callout">
          Pembuatan caption dibatalkan. Voiceover tetap aman — buat caption lagi
          kapan saja.
        </div>
      )}

      {captions && (
        <>
          <div className="caption-preview" aria-live="polite">
            {activeCue ? (
              <p>
                {activeCue.wordIndexes.map((wordIndex) => {
                  const word = captions.words[wordIndex];
                  if (!word) return null;
                  return (
                    <span
                      key={wordIndex}
                      className={wordIndex === activeWordIndex ? "is-active-word" : ""}
                    >
                      {word.text}{" "}
                    </span>
                  );
                })}
              </p>
            ) : (
              <p className="is-idle">
                Putar voiceover di atas untuk melihat kata aktif mengikuti suaranya.
              </p>
            )}
          </div>

          <div className="cue-list">
            {captions.cues.map((cue, cueIndex) => {
              const lowCount = lowConfidenceIn(cue.wordIndexes);
              const isActiveCue = cueIndex === activeCueIndex;
              return (
                <div
                  key={`${cue.startMs}-${cueIndex}`}
                  className={`cue-row ${isActiveCue ? "is-active" : ""}`}
                >
                  <button
                    type="button"
                    className="cue-time mono"
                    title="Putar dari menit ini"
                    aria-label={`Putar dari ${formatClock(cue.startMs)}`}
                    onClick={() => onSeek(cue.startMs)}
                  >
                    {formatClock(cue.startMs)}
                  </button>
                  <Input
                    value={cueTexts[cueIndex] ?? cue.text}
                    aria-label={`Teks caption baris ${cueIndex + 1}`}
                    onChange={(event) => {
                      const next = [...cueTexts];
                      next[cueIndex] = event.target.value;
                      setCueTexts(next);
                    }}
                  />
                  {lowCount > 0 && (
                    <span
                      className="cue-warn"
                      title={`${lowCount} kata berkeyakinan rendah — periksa ejaannya`}
                    >
                      <TriangleAlert size={13} /> {lowCount}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {correctionError && (
            <div className="inline-alert" role="alert">
              <AlertCircle size={15} />
              <span>{correctionError}</span>
            </div>
          )}

          <div className="caption-actions">
            <span className="hint">
              {captions.words.length} kata · {captions.cues.length} baris · model{" "}
              {captions.model ?? modelName}
              {dirty ? " · ada perubahan belum disimpan" : ""}
            </span>
            <div className="footer-action-group">
              <Button
                variant="quiet"
                size="sm"
                disabled={captionBusy}
                onClick={saveCorrection}
                loading={savingCorrection}
                icon={<Check size={13} />}
                className={dirty ? "" : undefined}
              >
                Simpan koreksi
              </Button>
              <Button
                variant="sun"
                size="sm"
                disabled={captionBusy || startingCaption}
                onClick={() => void generate()}
                icon={<RefreshCw size={13} />}
              >
                Buat ulang caption
              </Button>
            </div>
          </div>

          <p className="hint">
            File SRT tersedia setelah render MP4 berhasil di tahap Editor. Tanda{" "}
            <TriangleAlert size={11} /> berarti Whisper kurang yakin dengan kata itu —
            biasanya nama produk.
          </p>
        </>
      )}
    </section>
  );
};
