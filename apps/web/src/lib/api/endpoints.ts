/** Typed API calls, one function per endpoint the UI needs. */

import { api, publicApi } from "@/lib/api/client";
import type {
  CreateResearchInput,
  Page,
  ProjectItem,
  ResearchCreated,
  ResearchListItem,
  ResearchReport,
  ResearchStatus,
  SourceItem,
  StreamToken,
  TaskItem,
  TokenPair,
  UsageReport,
  UserMe,
} from "@/lib/api/types";

export const authApi = {
  register: (input: { email: string; password: string; display_name: string }) =>
    publicApi<TokenPair>("/auth/register", { method: "POST", body: JSON.stringify(input) }),
  login: (input: { email: string; password: string }) =>
    publicApi<TokenPair>("/auth/login", { method: "POST", body: JSON.stringify(input) }),
};

export const usersApi = {
  me: () => api<UserMe>("/users/me"),
};

export const projectsApi = {
  list: (limit = 50) => api<Page<ProjectItem>>(`/projects?limit=${limit}`),
  get: (id: string) => api<ProjectItem>(`/projects/${id}`),
  create: (input: { name: string; description?: string | null }) =>
    api<ProjectItem>("/projects", { method: "POST", body: JSON.stringify(input) }),
  update: (id: string, input: { name?: string; description?: string | null }) =>
    api<ProjectItem>(`/projects/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
  remove: (id: string) => api<void>(`/projects/${id}`, { method: "DELETE" }),
};

export const researchApi = {
  create: (input: CreateResearchInput) =>
    api<ResearchCreated>("/research", { method: "POST", body: JSON.stringify(input) }),
  list: (params: { limit?: number; status?: string; project_id?: string; cursor?: string } = {}) => {
    const query = new URLSearchParams();
    if (params.limit) query.set("limit", String(params.limit));
    if (params.status) query.set("status", params.status);
    if (params.project_id) query.set("project_id", params.project_id);
    if (params.cursor) query.set("cursor", params.cursor);
    return api<Page<ResearchListItem>>(`/research?${query.toString()}`);
  },
  get: (id: string) => api<ResearchStatus>(`/research/${id}`),
  cancel: (id: string) => api<ResearchStatus>(`/research/${id}/cancel`, { method: "POST" }),
  resume: (id: string) => api<ResearchCreated>(`/research/${id}/resume`, { method: "POST" }),
  report: (id: string) => api<ResearchReport>(`/research/${id}/report`),
  sources: (id: string) => api<SourceItem[]>(`/research/${id}/sources`),
  tasks: (id: string) => api<TaskItem[]>(`/research/${id}/tasks`),
  streamToken: (id: string) =>
    api<StreamToken>(`/research/${id}/stream-token`, { method: "POST" }),
};

export const usageApi = {
  get: (groupBy: "day" | "provider" | "job" = "day") =>
    api<UsageReport>(`/usage?group_by=${groupBy}`),
};
