import { useEffect, useState } from "react";
import { FolderOpen, LoaderCircle, Trash2, TriangleAlert } from "lucide-react";
import { api, ApiError } from "../../lib/api";
import { useProjectActions, useProjectJobs } from "../../lib/queries";
import type { Project } from "../../lib/types";
import { Button } from "../ui/Button";
import { Field, Input } from "../ui/Field";
import { ConfirmDialog, Modal } from "../ui/Modal";
import { useToast } from "../ui/toast-context";

export const ManageProjectDialog = ({
  open,
  project,
  onClose,
  onDeleted,
}: {
  open: boolean;
  project: Project;
  onClose: () => void;
  onDeleted: () => void;
}) => {
  const notify = useToast();
  const { rename, move, remove } = useProjectActions(project.id);

  const [name, setName] = useState(project.name);
  const [folder, setFolder] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteFiles, setDeleteFiles] = useState(true);

  useEffect(() => {
    if (open) {
      setName(project.name);
      setFolder("");
      setError(null);
      setDeleteFiles(true);
      setConfirmingDelete(false);
    }
  }, [open, project.id, project.name]);

  const busy = rename.isPending || move.isPending;
  const jobsQuery = useProjectJobs(project.id);
  const jobActive = (jobsQuery.data ?? []).some(
    (job) => job.status === "running" || job.status === "queued",
  );
  const moving = folder.trim() !== "" && folder.trim() !== project.folderPath;

  const close = () => {
    if (busy) return;
    onClose();
  };

  const save = async () => {
    const cleanName = name.trim();
    if (!cleanName) {
      setError("Nama proyek wajib diisi.");
      return;
    }
    setError(null);
    try {
      if (cleanName !== project.name) {
        await rename.mutateAsync(cleanName);
      }
      const targetRoot = folder.trim();
      if (targetRoot && targetRoot !== project.folderPath) {
        await move.mutateAsync(targetRoot);
      }
      notify("Pengaturan proyek disimpan.", "success");
      onClose();
    } catch (saveError) {
      setError(
        saveError instanceof ApiError
          ? saveError.message
          : "Perubahan proyek gagal disimpan.",
      );
    }
  };

  const pickFolder = async () => {
    setPicking(true);
    try {
      const selected = await api.pickFolder(project.folderPath);
      if (selected) setFolder(selected);
    } catch (pickError) {
      setError(
        pickError instanceof ApiError
          ? pickError.message
          : "Dialog folder tidak dapat dibuka.",
      );
    } finally {
      setPicking(false);
    }
  };

  const confirmDelete = async () => {
    try {
      await remove.mutateAsync(deleteFiles);
      notify("Proyek dihapus.", "success");
      setConfirmingDelete(false);
      onDeleted();
    } catch (deleteError) {
      setConfirmingDelete(false);
      setError(
        deleteError instanceof ApiError
          ? deleteError.message
          : "Proyek gagal dihapus.",
      );
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={close}
        title="Kelola proyek"
        description="Ubah nama atau pindahkan folder proyek. Video dan aset lain ikut berpindah."
        footer={
          <>
            <Button variant="quiet" onClick={close} disabled={busy}>
              Batal
            </Button>
            <Button
              variant="primary"
              onClick={save}
              loading={busy}
              disabled={jobActive && moving}
            >
              Simpan perubahan
            </Button>
          </>
        }
      >
        <Field label="Nama proyek">
          {(id) => (
            <Input
              id={id}
              value={name}
              maxLength={80}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </Field>

        <Field
          label="Pindahkan ke folder induk"
          optional
          hint={`Saat ini: ${project.folderPath}`}
        >
          {(id) => (
            <div className="input-row">
              <Input
                id={id}
                value={folder}
                disabled={jobActive}
                placeholder="Biarkan kosong untuk tetap di lokasi sekarang"
                onChange={(event) => setFolder(event.target.value)}
              />
              <Button
                variant="secondary"
                onClick={pickFolder}
                disabled={picking || jobActive}
                icon={
                  picking ? (
                    <LoaderCircle size={14} className="spin" />
                  ) : (
                    <FolderOpen size={14} />
                  )
                }
              >
                Pilih
              </Button>
            </div>
          )}
        </Field>

        {jobActive && (
          <div className="callout" role="status">
            Ada proses yang sedang berjalan untuk proyek ini. Pindah folder dan
            hapus dinonaktifkan sampai prosesnya selesai atau dibatalkan.
          </div>
        )}

        {error && (
          <div className="inline-alert" role="alert">
            <TriangleAlert size={15} />
            <span>{error}</span>
          </div>
        )}

        <div className="danger-zone">
          <div>
            <b>Hapus proyek</b>
            <small>
              Proyek hilang dari daftar. File dapat dihapus permanen dari disk.
            </small>
          </div>
          <Button
            variant="danger"
            size="sm"
            icon={<Trash2 size={14} />}
            onClick={() => setConfirmingDelete(true)}
            disabled={busy || jobActive}
          >
            Hapus
          </Button>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmingDelete}
        title={`Hapus “${project.name}”?`}
        description="Tindakan ini tidak bisa dibatalkan."
        confirmLabel={deleteFiles ? "Hapus proyek dan file" : "Hapus dari daftar"}
        loading={remove.isPending}
        onClose={() => setConfirmingDelete(false)}
        onConfirm={() => void confirmDelete()}
      >
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={deleteFiles}
            onChange={(event) => setDeleteFiles(event.target.checked)}
          />
          <span>
            Ikut hapus folder proyek dari disk, termasuk video sumber dan hasil
            render.
          </span>
        </label>
        <p className="modal-note mono" title={project.folderPath}>
          {project.folderPath}
        </p>
      </ConfirmDialog>
    </>
  );
};
