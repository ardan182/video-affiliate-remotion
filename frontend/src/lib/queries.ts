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
