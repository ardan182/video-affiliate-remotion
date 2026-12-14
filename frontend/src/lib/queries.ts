import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";

export const useHealth = () =>
  useQuery({
    queryKey: ["health"],
    queryFn: api.health,
    retry: false,
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
  });

export const useProjects = () =>
  useQuery({
    queryKey: ["projects"],
    queryFn: api.listProjects,
  });

export const useProject = (projectId: string | undefined) =>
  useQuery({
    queryKey: ["projects", projectId],
    queryFn: () => api.getProject(projectId as string),
    enabled: Boolean(projectId),
  });

export const useSecrets = () =>
  useQuery({
    queryKey: ["secrets"],
    queryFn: api.getSecrets,
  });

export const useVoices = (provider: string, language: string) =>
  useQuery({
    queryKey: ["voices", provider, language],
    queryFn: () => api.getVoices(provider, language),
    enabled: provider !== "import",
  });

export const useJob = (jobId: string | null) =>
  useQuery({
    queryKey: ["job", jobId],
    queryFn: () => api.getJob(jobId as string),
    enabled: Boolean(jobId),
    refetchInterval: (query) => {
      const job = query.state.data;
      return !job || job.status === "running" || job.status === "queued"
        ? 800
        : false;
    },
  });

export const useProjectJobs = (projectId: string | undefined) =>
  useQuery({
    queryKey: ["project-jobs", projectId],
    queryFn: () => api.listProjectJobs(projectId as string),
    enabled: Boolean(projectId),
    refetchInterval: (query) =>
      query.state.data?.some(
        (job) => job.status === "running" || job.status === "queued",
      )
        ? 1500
        : false,
  });

/**
 * Pulihkan job terakhir sebuah jenis setelah reload/restart: job aktif
 * (panel progres + batal muncul lagi) atau job terakhir yang gagal/dibatalkan
 * (panel coba lagi muncul lagi). Job sukses tidak dipulihkan karena hasilnya
 * sudah tercermin di data proyek — kecuali diminta (mis. output pratinjau).
 */
export const useHydratedJobId = (
  projectId: string,
  type: string,
  includeSucceeded = false,
) => {
  const [jobId, setJobId] = useState<string | null>(null);
  const jobsQuery = useProjectJobs(projectId);
  const jobs = jobsQuery.data;

  useEffect(() => {
    if (jobId || !jobs) return;
    const latest = jobs.find((job) => job.type === type);
    if (!latest) return;
    if (latest.status === "succeeded" && !includeSucceeded) return;
    setJobId(latest.id);
  }, [jobId, jobs, type, includeSucceeded]);

  return [jobId, setJobId] as const;
};

export const useRenderPreflight = (
  projectId: string,
  ratio: string,
  resolution: string,
  enabled: boolean,
) =>
  useQuery({
    queryKey: ["render-preflight", projectId, ratio, resolution],
    queryFn: () => api.getRenderPreflight(projectId, ratio, resolution),
    enabled: enabled && Boolean(projectId),
  });

export const useCustomPresets = () =>
  useQuery({
    queryKey: ["custom-presets"],
    queryFn: api.listCustomPresets,
  });

export const useSettings = () =>
  useQuery({
    queryKey: ["settings"],
    queryFn: api.getSettings,
  });

export const useCreateProject = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ name, rootPath }: { name: string; rootPath?: string }) =>
      api.createProject(name, rootPath),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
  });
};

export const useUpdateSettings = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.updateSettings,
    onSuccess: (settings) => {
      queryClient.setQueryData(["settings"], settings);
      void queryClient.invalidateQueries({ queryKey: ["health"] });
    },
  });
};

export const useProjectActions = (projectId: string) => {
  const queryClient = useQueryClient();
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["projects"] });
    void queryClient.invalidateQueries({ queryKey: ["projects", projectId] });
  };

  const rename = useMutation({
    mutationFn: (name: string) => api.renameProject(projectId, name),
    onSuccess: invalidate,
  });
  const move = useMutation({
    mutationFn: (rootPath: string) => api.moveProject(projectId, rootPath),
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: (deleteFiles: boolean) =>
      api.deleteProject(projectId, deleteFiles),
    onSuccess: invalidate,
  });

  return { rename, move, remove };
};
