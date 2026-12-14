import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { FolderOpen, LoaderCircle } from "lucide-react";
import { useCreateProject, useSettings } from "../../lib/queries";
import { api, ApiError } from "../../lib/api";
import { Button } from "../ui/Button";
import { Field, Input } from "../ui/Field";
import { Modal } from "../ui/Modal";
import { useToast } from "../ui/toast-context";

export const NewProjectDialog = ({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) => {
  const navigate = useNavigate();
  const notify = useToast();
  const settings = useSettings();
  const createProject = useCreateProject();

  const [name, setName] = useState("");
  const [folder, setFolder] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  const defaultRoot = settings.data?.projectsRoot ?? "";
  const effectiveFolder = folder.trim() || defaultRoot;

  const close = () => {
    if (createProject.isPending) return;
    setName("");
    setFolder("");
    setError(null);
    onClose();
  };

  const submit = () => {
    const cleanName = name.trim();
    if (!cleanName) {
      setError("Nama proyek wajib diisi.");
      return;
    }
    setError(null);
    createProject.mutate(
      {
        name: cleanName,
        rootPath: folder.trim() ? folder.trim() : undefined,
      },
      {
        onSuccess: (project) => {
          notify(`Proyek “${project.name}” dibuat.`, "success");
          setName("");
          setFolder("");
          onClose();
          navigate(`/projects/${project.id}`);
        },
        onError: (mutationError) => {
          setError(
            mutationError instanceof ApiError
              ? mutationError.message
              : "Proyek gagal dibuat. Coba lagi.",
          );
        },
      },
    );
  };

  const pickFolder = async () => {
    setPicking(true);
    try {
      const selected = await api.pickFolder(effectiveFolder || undefined);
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

  return (
    <Modal
      open={open}
      onClose={close}
      title="Proyek baru"
      description="Satu proyek berisi satu video sumber, naskah, VO, caption, dan hasil render."
      footer={
        <>
          <Button variant="quiet" onClick={close} disabled={createProject.isPending}>
            Batal
          </Button>
          <Button
            type="submit"
            form="new-project-form"
            variant="primary"
            loading={createProject.isPending}
          >
            Buat proyek
          </Button>
        </>
      }
    >
      <form
        id="new-project-form"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Field label="Nama proyek" error={error}>
          {(id) => (
            <Input
              id={id}
              autoFocus
              value={name}
              maxLength={80}
              placeholder="Contoh: Serum Glow — Desember"
              onChange={(event) => {
                setName(event.target.value);
                if (error) setError(null);
              }}
            />
          )}
        </Field>

        <Field
          label="Folder proyek"
          optional
          hint={
            defaultRoot
              ? `Kosongkan untuk memakai folder utama: ${defaultRoot}`
              : "Kosongkan untuk memakai folder utama di Pengaturan."
          }
        >
          {(id) => (
            <div className="input-row">
              <Input
                id={id}
                value={folder}
                placeholder={defaultRoot || "D:\\AffiliateProjects"}
                onChange={(event) => setFolder(event.target.value)}
              />
              <Button
                variant="secondary"
                icon={
                  picking ? (
                    <LoaderCircle size={14} className="spin" />
                  ) : (
                    <FolderOpen size={14} />
                  )
                }
                onClick={pickFolder}
                disabled={picking}
              >
                Pilih
              </Button>
            </div>
          )}
        </Field>

        <p className="form-note">
          Folder baru dibuat otomatis beserta subfolder input, audio, caption, dan
          render. Video sumber tidak pernah ditimpa.
        </p>
      </form>
    </Modal>
  );
};
