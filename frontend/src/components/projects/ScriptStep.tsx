import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  LoaderCircle,
  Sparkles,
} from "lucide-react";
import { api, ApiError } from "../../lib/api";
import {
  countWords,
  estimateSpeechSeconds,
  formatDurationShort,
} from "../../lib/format";
import type {
  ProductInfo,
  Project,
  ScriptState,
  ScriptVariant,
} from "../../lib/types";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Field, Input, Textarea } from "../ui/Field";
import { Segmented } from "../ui/Segmented";

type ScriptForm = {
  product: ProductInfo;
  text: string;
  variants: ScriptVariant[];
  selectedVariantId: string | null;
  variantCount: number;
  targetDurationSeconds: number;
  language: "id" | "en";
};

const TARGET_PRESETS = [30, 60, 120];
const VARIANT_OPTIONS = [
  { value: "1", label: "1 varian" },
  { value: "3", label: "3 varian" },
  { value: "5", label: "5 varian" },
];

const initialForm = (project: Project): ScriptForm => {
  const script: ScriptState | null = project.script;
  return {
    product: project.product ?? {
      name: "",
      description: "",
      benefits: "",
      audience: "",
      price: "",
    },
    text: script?.text ?? "",
    variants: script?.variants ?? [],
    selectedVariantId: script?.selectedVariantId ?? null,
    variantCount: script?.variantCount ?? 3,
    targetDurationSeconds: script?.targetDurationSeconds ?? 30,
    language: script?.language ?? "id",
  };
};

const toPayload = (form: ScriptForm) => ({
  product: form.product,
  script: {
    mode: "paste" as const,
    text: form.text,
    variants: form.variants,
    selectedVariantId: form.selectedVariantId,
    variantCount: form.variantCount,
    targetDurationSeconds: form.targetDurationSeconds,
    language: form.language,
  },
});

type SaveStatus = "saved" | "dirty" | "saving" | "error";

export const ScriptStep = ({
  project,
  onPrev,
  onNext,
}: {
  project: Project;
  onPrev: () => void;
  onNext: () => void;
}) => {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<ScriptForm>(() => initialForm(project));
  const [targetMode, setTargetMode] = useState<string>(() =>
    TARGET_PRESETS.includes(project.script?.targetDurationSeconds ?? 30)
      ? String(project.script?.targetDurationSeconds ?? 30)
      : "custom",
  );
  const [customText, setCustomText] = useState<string>(() =>
    String(project.script?.targetDurationSeconds ?? 45),
  );

  const initialPayloadJson = JSON.stringify(toPayload(initialForm(project)));
  const [savedJson, setSavedJson] = useState(initialPayloadJson);
  const savedJsonRef = useRef(initialPayloadJson);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const saveChainRef = useRef<Promise<unknown>>(Promise.resolve());
  const [flushing, setFlushing] = useState(false);

  const targetSeconds =
    targetMode === "custom"
      ? Number.parseInt(customText, 10)
      : Number(targetMode);
  const targetInvalid =
    Number.isNaN(targetSeconds) || targetSeconds < 5 || targetSeconds > 180;

  const effectiveForm: ScriptForm = {
    ...form,
    targetDurationSeconds: targetInvalid ? form.targetDurationSeconds : targetSeconds,
  };
  const payloadJson = JSON.stringify(toPayload(effectiveForm));
  const dirty = !targetInvalid && payloadJson !== savedJson;
  const saveStatus: SaveStatus = saving
    ? "saving"
    : saveError
      ? "error"
      : dirty
        ? "dirty"
        : "saved";

  const doSave = async (snapshotJson: string): Promise<boolean> => {
    if (snapshotJson === savedJsonRef.current) return true;
    setSaving(true);
    try {
      const payload = JSON.parse(snapshotJson) as ReturnType<typeof toPayload>;
      const updated = await api.updateScriptWorkspace(project.id, payload);
      savedJsonRef.current = snapshotJson;
      setSavedJson(snapshotJson);
      setSaveError(null);
      queryClient.setQueryData(["projects", project.id], updated);
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      return true;
    } catch (error) {
      setSaveError(
        error instanceof ApiError
          ? error.message
          : "Naskah gagal disimpan. Periksa layanan lokal, lalu coba lagi.",
      );
      return false;
    } finally {
      setSaving(false);
    }
  };

  const enqueueSave = (snapshotJson: string): Promise<boolean> => {
    const task = saveChainRef.current.then(() => doSave(snapshotJson));
    saveChainRef.current = task.then(
      () => undefined,
      () => undefined,
    );
    return task;
  };

  useEffect(() => {
    if (targetInvalid || payloadJson === savedJsonRef.current) return;
    const timer = window.setTimeout(() => {
      void enqueueSave(payloadJson);
    }, 700);
    return () => window.clearTimeout(timer);
    // enqueueSave sengaja tidak dimasukkan: snapshot adalah sumber kebenaran.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payloadJson, targetInvalid]);

  const flushAndNext = async () => {
    setFlushing(true);
    const ok = await enqueueSave(payloadJson);
    setFlushing(false);
    if (ok || payloadJson === savedJsonRef.current) onNext();
  };

  const updateProduct = (patch: Partial<ProductInfo>) =>
    setForm((current) => ({
      ...current,
      product: { ...current.product, ...patch },
    }));

  const updateScript = (patch: Partial<ScriptForm>) =>
    setForm((current) => ({ ...current, ...patch }));

  const words = countWords(form.text);
  const estimatedSeconds = estimateSpeechSeconds(form.text, form.language);
  const videoSeconds = project.video
    ? Math.round(project.video.durationMs / 1000)
    : null;
  const overThreeMinutes = estimatedSeconds > 180;
  const overTarget =
    form.text.trim() !== "" &&
    !targetInvalid &&
    estimatedSeconds > Math.max(targetSeconds * 1.5, targetSeconds + 20);

  const saveBadge = {
    saved: (
      <Badge tone="ok" dot>
        <Check size={10} /> Tersimpan otomatis
      </Badge>
    ),
    dirty: (
      <Badge tone="warn" dot>
        Belum tersimpan
      </Badge>
    ),
    saving: (
      <Badge tone="info">
        <LoaderCircle size={10} className="spin" /> Menyimpan…
      </Badge>
    ),
    error: (
      <Badge tone="bad" dot>
        Gagal menyimpan
      </Badge>
    ),
  }[saveStatus];

  return (
    <div className="stage">
      <div className="card-head">
        <div>
          <h2>2. Siapkan naskah</h2>
          <p>
            Tulis atau tempel naskah voiceover. Data produk membantumu nanti saat
            membuat draft Google.
          </p>
        </div>
        {saveBadge}
      </div>

      <span className="section-label">Data produk</span>
      <div className="form-grid">
        <Field label="Nama produk">
          {(id) => (
            <Input
              id={id}
              value={form.product.name}
              maxLength={120}
              placeholder="Contoh: Serum Glow Vitamin C"
              onChange={(event) => updateProduct({ name: event.target.value })}
            />
          )}
        </Field>
        <Field label="Harga atau promo" optional>
          {(id) => (
            <Input
              id={id}
              value={form.product.price}
              maxLength={120}
              placeholder="Contoh: Diskon 25% minggu ini"
              onChange={(event) => updateProduct({ price: event.target.value })}
            />
          )}
        </Field>
      </div>

      <Field label="Deskripsi produk">
        {(id) => (
          <Textarea
            id={id}
            value={form.product.description}
            maxLength={1000}
            rows={3}
            placeholder="Ceritakan produknya singkat saja: tekstur, cara pakai, isi, dan hal penting lain."
            onChange={(event) =>
              updateProduct({ description: event.target.value })
            }
          />
        )}
      </Field>

      <div className="form-grid">
        <Field label="Manfaat utama">
          {(id) => (
            <Input
              id={id}
              value={form.product.benefits}
              maxLength={500}
              placeholder="Contoh: Membantu kulit tampak lebih cerah"
              onChange={(event) =>
                updateProduct({ benefits: event.target.value })
              }
            />
          )}
        </Field>
        <Field label="Target pembeli">
          {(id) => (
            <Input
              id={id}
              value={form.product.audience}
              maxLength={300}
              placeholder="Contoh: Kulit kusam, usia 20–35"
              onChange={(event) =>
                updateProduct({ audience: event.target.value })
              }
            />
          )}
        </Field>
      </div>

      <span className="section-label">Cara menyiapkan naskah</span>
      <Segmented
        value="paste"
        ariaLabel="Cara menyiapkan naskah"
        options={[
          { value: "paste", label: "Tulis / tempel" },
          {
            value: "generate",
            label: "Buat draft Google",
            disabled: true,
            description: "Tahap VO",
          },
        ]}
        onChange={() => undefined}
      />
      <div className="draft-note">
        <Sparkles size={15} />
        <span>
          Draft otomatis dari Gemini menyusul di tahap VO &amp; Caption. Untuk sekarang
          tulis sendiri atau tempel naskah dari sumber lain.
        </span>
      </div>

      <Field
        label="Naskah voiceover"
        hint="Estimasi hanya panduan dari jumlah kata. Durasi sesungguhnya tampil setelah VO dibuat di tahap berikutnya."
      >
        {(id) => (
          <Textarea
            id={id}
            className="script-textarea"
            value={form.text}
            rows={8}
            maxLength={10_000}
            placeholder="Tempel naskah promosimu di sini. Usahakan satu kalimat pendek per baris agar mudah dibaca sebagai caption nanti."
            onChange={(event) => updateScript({ text: event.target.value })}
          />
        )}
      </Field>

      <div className="script-stats" aria-live="polite">
        <span className="mono">
          {words} kata · {form.text.length} karakter
        </span>
        <span>
          Estimasi VO:{" "}
          <b className="mono">
            {form.text.trim()
              ? `± ${formatDurationShort(estimatedSeconds * 1000)}`
              : "—"}
          </b>
        </span>
        {videoSeconds !== null && form.text.trim() && (
          <span className="muted">
            Video sumber {formatDurationShort(videoSeconds * 1000)}
          </span>
        )}
      </div>

      {overThreeMinutes && (
        <div className="callout callout-warn" role="alert">
          Perkiraan naskah melebihi 3 menit. Persingkat naskah sebelum membuat VO —
          batas video dan VO pada MVP adalah 3 menit.
        </div>
      )}
      {!overThreeMinutes && overTarget && (
        <div className="callout">
          Estimasi naskah cukup jauh dari target{" "}
          {formatDurationShort(targetSeconds * 1000)}. Boleh saja, tetapi VO-nya akan
          lebih panjang dari target.
        </div>
      )}
      {videoSeconds !== null &&
        form.text.trim() &&
        estimatedSeconds > videoSeconds + 10 && (
          <div className="callout">
            VO diperkirakan lebih panjang dari video. Di tahap Editor kamu bisa memilih
            mengulang video atau menahan frame terakhir.
          </div>
        )}

      <div className="script-options-grid">
        <div>
          <span className="section-label">Bahasa naskah</span>
          <Segmented
            value={form.language}
            ariaLabel="Bahasa naskah"
            options={[
              { value: "id", label: "Indonesia" },
              { value: "en", label: "English" },
            ]}
            onChange={(value) =>
              updateScript({ language: value as "id" | "en" })
            }
          />
        </div>

        <div>
          <span className="section-label">Target durasi</span>
          <Segmented
            value={targetMode}
            ariaLabel="Target durasi"
            options={[
              { value: "30", label: "30 dtk" },
              { value: "60", label: "1 mnt" },
              { value: "120", label: "2 mnt" },
              { value: "custom", label: "Custom" },
            ]}
            onChange={(value) => {
              setTargetMode(value);
              if (value !== "custom") {
                setCustomText(value);
              }
            }}
          />
          {targetMode === "custom" && (
            <div className="custom-duration">
              <Input
                type="number"
                min={5}
                max={180}
                value={customText}
                aria-label="Durasi custom dalam detik"
                onChange={(event) => setCustomText(event.target.value)}
              />
              <span className="hint">detik (5–180)</span>
            </div>
          )}
          {targetInvalid && targetMode === "custom" && (
            <p className="field-message is-error">
              Target durasi harus antara 5 detik dan 3 menit.
            </p>
          )}
        </div>

        <div>
          <span className="section-label">Jumlah variasi draft</span>
          <Segmented
            value={String(form.variantCount)}
            ariaLabel="Jumlah variasi draft"
            options={VARIANT_OPTIONS}
            onChange={(value) =>
              updateScript({ variantCount: Number(value) })
            }
          />
          <p className="hint">Dipakai saat membuat draft Google di tahap VO.</p>
        </div>
      </div>

      {form.variants.length > 0 && (
        <div className="variant-list">
          <span className="section-label">Varian naskah</span>
          {form.variants.map((variant, index) => {
            const selected = form.selectedVariantId === variant.id;
            return (
              <div
                key={variant.id}
                className={`variant-card ${selected ? "is-selected" : ""}`}
              >
                <div className="variant-card-head">
                  <b>Varian {index + 1}</b>
                  <Badge tone={selected ? "ok" : "neutral"}>
                    {selected ? "Dipakai" : variant.source}
                  </Badge>
                </div>
                <Textarea
                  value={variant.text}
                  rows={4}
                  aria-label={`Teks varian ${index + 1}`}
                  onChange={(event) =>
                    updateScript({
                      variants: form.variants.map((item) =>
                        item.id === variant.id
                          ? { ...item, text: event.target.value }
                          : item,
                      ),
                    })
                  }
                />
                <div className="variant-actions">
                  <span className="hint">
                    {countWords(variant.text)} kata · ±{" "}
                    {formatDurationShort(
                      estimateSpeechSeconds(variant.text, form.language) * 1000,
                    )}
                  </span>
                  <Button
                    variant={selected ? "secondary" : "quiet"}
                    size="sm"
                    disabled={selected}
                    onClick={() =>
                      updateScript({
                        text: variant.text,
                        selectedVariantId: variant.id,
                      })
                    }
                  >
                    {selected ? "Sedang dipakai" : "Pakai varian ini"}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="callout">
        Periksa klaim produk, harga, dan promo sebelum dipakai. Pastikan tidak ada
        janji yang belum bisa kamu buktikan.
      </div>

      {saveError && (
        <div className="inline-alert" role="alert">
          <AlertCircle size={15} />
          <span>{saveError}</span>
          <Button
            variant="secondary"
            size="sm"
            loading={saving}
            onClick={() => void enqueueSave(payloadJson)}
          >
            Coba lagi
          </Button>
        </div>
      )}

      <div className="footer-actions">
        <Button variant="quiet" onClick={onPrev} icon={<ArrowLeft size={14} />}>
          Video
        </Button>
        <span className="footnote">
          {saveStatus === "saved" && "Naskah tersimpan otomatis di folder proyek."}
          {saveStatus === "dirty" && "Perubahanmu akan disimpan sebentar lagi."}
          {saveStatus === "saving" && "Menyimpan naskah…"}
          {saveStatus === "error" && "Perubahan terakhir belum tersimpan."}
        </span>
        <Button
          variant="primary"
          disabled={!form.text.trim() || targetInvalid}
          loading={flushing}
          onClick={() => void flushAndNext()}
          icon={<ArrowRight size={14} />}
        >
          Selanjutnya: VO &amp; Caption
        </Button>
      </div>
    </div>
  );
};
