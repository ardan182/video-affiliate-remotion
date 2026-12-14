import type {
  AppSettings,
  ClipUpdate,
  Health,
  Project,
  ProjectListResponse,
  CustomPreset,
  EditorConfig,
  ProjectResponse,
  RenderPreflight,
  ScriptWorkspacePayload,
  SecretStatus,
  SettingsResponse,
  UploadProgress,
  VoiceGeneratePayload,
  VoiceJob,
  VoicesResponse,
} from "./types";

export class ApiError extends Error {
  status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch (error) {
    throw new ApiError(
      error instanceof Error
        ? `Tidak dapat terhubung ke layanan lokal: ${error.message}`
        : "Tidak dapat terhubung ke layanan lokal.",
    );
  }

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as
      | { detail?: unknown }
      | null;
    const detail =
      typeof payload?.detail === "string"
        ? payload.detail
        : `Permintaan gagal (HTTP ${response.status}).`;
    throw new ApiError(detail, response.status);
  }

  return (await response.json()) as T;
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

const uploadFile = (
  path: string,
  file: File,
  onProgress?: UploadProgress,
  fields?: Record<string, string>,
): Promise<Project> =>
  new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", path);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    xhr.onerror = () =>
      reject(new ApiError("Unggahan gagal. Periksa koneksi ke layanan lokal."));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const payload = JSON.parse(xhr.responseText) as ProjectResponse;
          resolve(payload.project);
        } catch {
          reject(new ApiError("Respons unggahan tidak valid."));
        }
        return;
      }
      let message = `Unggahan gagal (HTTP ${xhr.status}).`;
      try {
        const payload = JSON.parse(xhr.responseText) as { detail?: unknown };
        if (typeof payload.detail === "string") message = payload.detail;
      } catch {
        // Keep default message.
      }
      reject(new ApiError(message, xhr.status));
    };
    const formData = new FormData();
    formData.append("file", file);
    if (fields) {
      for (const [key, value] of Object.entries(fields)) {
        formData.append(key, value);
      }
    }
    xhr.send(formData);
  });

export const api = {
  health: () => request<Health>("/api/health"),

  listProjects: async () =>
    (await request<ProjectListResponse>("/api/projects")).projects,

  getProject: async (projectId: string) =>
    (await request<ProjectResponse>(`/api/projects/${projectId}`)).project,

  createProject: async (name: string, rootPath?: string) =>
    (
      await request<ProjectResponse>(
        "/api/projects",
        json("POST", { name, rootPath }),
      )
    ).project,

  renameProject: async (projectId: string, name: string) =>
    (
      await request<ProjectResponse>(
        `/api/projects/${projectId}`,
        json("PATCH", { name }),
      )
    ).project,

  moveProject: async (projectId: string, rootPath: string) =>
    (
      await request<ProjectResponse>(
        `/api/projects/${projectId}/move`,
        json("POST", { rootPath }),
      )
    ).project,

  deleteProject: async (projectId: string, deleteFiles: boolean) =>
    request<{ ok: boolean }>(
      `/api/projects/${projectId}?confirm=true&deleteFiles=${deleteFiles}`,
      { method: "DELETE" },
    ),

  updateScriptWorkspace: async (
    projectId: string,
    payload: ScriptWorkspacePayload,
  ) =>
    (
      await request<ProjectResponse>(
        `/api/projects/${projectId}/script`,
        json("PUT", payload),
      )
    ).project,

  openFolder: async (projectId: string) =>
    request<{ ok: boolean; path: string }>(
      `/api/projects/${projectId}/open-folder`,
      { method: "POST" },
    ),

  getSettings: async () =>
    (await request<SettingsResponse>("/api/settings")).settings,

  updateSettings: async (payload: Partial<AppSettings>) =>
    (
      await request<SettingsResponse>(
        "/api/settings",
        json("PUT", payload),
      )
    ).settings,

  getVoices: async (provider: string, language: string) =>
    request<VoicesResponse>(
      `/api/tts/voices?provider=${provider}&language=${language}`,
    ),

  generateVoice: async (projectId: string, payload: VoiceGeneratePayload) =>
    (await request<{ job: VoiceJob }>(`/api/projects/${projectId}/voice`, json("POST", payload))).job,

  previewVoice: async (projectId: string, payload: VoiceGeneratePayload) =>
    (
      await request<{ job: VoiceJob }>(
        `/api/projects/${projectId}/voice/preview`,
        json("POST", payload),
      )
    ).job,

  getJob: async (jobId: string) =>
    (await request<{ job: VoiceJob }>(`/api/jobs/${jobId}`)).job,

  listProjectJobs: async (projectId: string) =>
    (await request<{ jobs: VoiceJob[] }>(`/api/projects/${projectId}/jobs`)).jobs,

  getRenderPreflight: async (projectId: string, ratio: string, resolution: string) =>
    (
      await request<{ preflight: RenderPreflight }>(
        `/api/projects/${projectId}/render/preflight?ratio=${encodeURIComponent(ratio)}&resolution=${encodeURIComponent(resolution)}`,
      )
    ).preflight,

  cancelJob: async (jobId: string) =>
    (await request<{ job: VoiceJob }>(`/api/jobs/${jobId}/cancel`, { method: "POST" })).job,

  importVoice: (
    projectId: string,
    file: File,
    onProgress?: UploadProgress,
  ): Promise<Project> =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `/api/projects/${projectId}/voice/import`);
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      };
      xhr.onerror = () =>
        reject(new ApiError("Impor audio gagal. Periksa koneksi ke layanan lokal."));
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const payload = JSON.parse(xhr.responseText) as ProjectResponse;
            resolve(payload.project);
          } catch {
            reject(new ApiError("Respons impor audio tidak valid."));
          }
          return;
        }
        let message = `Impor audio gagal (HTTP ${xhr.status}).`;
        try {
          const payload = JSON.parse(xhr.responseText) as { detail?: unknown };
          if (typeof payload.detail === "string") message = payload.detail;
        } catch {
          // Keep default message.
        }
        reject(new ApiError(message, xhr.status));
      };
      const formData = new FormData();
      formData.append("file", file);
      xhr.send(formData);
    }),

  generateCaptions: async (projectId: string, language: string) =>
    (
      await request<{ job: VoiceJob }>(
        `/api/projects/${projectId}/captions`,
        json("POST", { language }),
      )
    ).job,

  updateCaptionWords: async (projectId: string, texts: string[]) =>
    (
      await request<ProjectResponse>(
        `/api/projects/${projectId}/captions/words`,
        json("PUT", { texts }),
      )
    ).project,

  getSecrets: async () =>
    (await request<{ providers: SecretStatus[] }>("/api/settings/secrets")).providers,

  setSecret: async (provider: string, apiKey: string) =>
    (
      await request<{ provider: SecretStatus }>(
        `/api/settings/secrets/${provider}`,
        json("PUT", { apiKey }),
      )
    ).provider,

  deleteSecret: async (provider: string) =>
    (
      await request<{ provider: SecretStatus }>(
        `/api/settings/secrets/${provider}`,
        { method: "DELETE" },
      )
    ).provider,

  testProvider: async (provider: string) =>
    request<{ ok: boolean; message: string }>(
      `/api/settings/secrets/${provider}/test`,
      json("POST", { provider }),
    ),

  startRender: async (projectId: string, editor: EditorConfig) =>
    (
      await request<{ job: VoiceJob }>(
        `/api/projects/${projectId}/render`,
        json("POST", { editor }),
      )
    ).job,

  updateEditor: async (projectId: string, editor: EditorConfig) =>
    (
      await request<ProjectResponse>(
        `/api/projects/${projectId}/editor`,
        json("PUT", editor),
      )
    ).project,

  uploadMusic: (projectId: string, file: File, onProgress?: UploadProgress) =>
    uploadFile(`/api/projects/${projectId}/music`, file, onProgress),

  uploadClip: (
    projectId: string,
    file: File,
    afterId?: string,
    onProgress?: UploadProgress,
  ) =>
    uploadFile(
      `/api/projects/${projectId}/clips`,
      file,
      onProgress,
      afterId ? { afterId } : undefined,
    ),

  updateClips: async (projectId: string, clips: ClipUpdate[]) =>
    (
      await request<ProjectResponse>(
        `/api/projects/${projectId}/clips`,
        json("PUT", { clips }),
      )
    ).project,

  deleteClip: async (projectId: string, clipId: string) =>
    (
      await request<ProjectResponse>(
        `/api/projects/${projectId}/clips/${clipId}`,
        { method: "DELETE" },
      )
    ).project,

  splitClip: async (projectId: string, clipId: string, atMs: number) =>
    (
      await request<ProjectResponse>(
        `/api/projects/${projectId}/clips/${clipId}/split`,
        json("POST", { atMs: Math.round(atMs) }),
      )
    ).project,

  deleteMusic: async (projectId: string) =>
    (
      await request<ProjectResponse>(`/api/projects/${projectId}/music`, {
        method: "DELETE",
      })
    ).project,

  uploadWatermarkImage: (
    projectId: string,
    file: File,
    onProgress?: UploadProgress,
  ) => uploadFile(`/api/projects/${projectId}/watermark-image`, file, onProgress),

  deleteWatermarkImage: async (projectId: string) =>
    (
      await request<ProjectResponse>(
        `/api/projects/${projectId}/watermark-image`,
        { method: "DELETE" },
      )
    ).project,

  listCustomPresets: async () =>
    (await request<{ presets: CustomPreset[] }>("/api/presets/custom")).presets,

  createCustomPreset: async (name: string, config: EditorConfig) =>
    (
      await request<{ preset: CustomPreset }>(
        "/api/presets/custom",
        json("POST", { name, config }),
      )
    ).preset,

  deleteCustomPreset: async (presetId: string) =>
    request<{ ok: boolean }>(`/api/presets/custom/${presetId}`, {
      method: "DELETE",
    }),

  pickFolder: async (initialPath?: string) =>
    (
      await request<{ path: string }>(
        "/api/fs/pick-folder",
        json("POST", { initialPath }),
      )
    ).path,

  uploadVideo: (
    projectId: string,
    file: File,
    onProgress?: UploadProgress,
  ): Promise<Project> =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `/api/projects/${projectId}/video`);
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      };
      xhr.onerror = () =>
        reject(new ApiError("Upload gagal. Periksa koneksi ke layanan lokal."));
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const payload = JSON.parse(xhr.responseText) as ProjectResponse;
            resolve(payload.project);
          } catch {
            reject(new ApiError("Respons upload tidak valid."));
          }
          return;
        }
        let message = `Upload gagal (HTTP ${xhr.status}).`;
        try {
          const payload = JSON.parse(xhr.responseText) as { detail?: unknown };
          if (typeof payload.detail === "string") message = payload.detail;
        } catch {
          // Keep default message.
        }
        reject(new ApiError(message, xhr.status));
      };
      const formData = new FormData();
      formData.append("file", file);
      xhr.send(formData);
    }),
};
