/** Shared shapes for every API response the UI touches.

 * These mirror the Pydantic models in `apps/api`. Keeping them in one file means a backend
 * rename shows up as a TypeScript error on the screen that uses it, not as a blank panel.
 */

export type JobStatus = "queued" | "running" | "completed" | "failed" | "cancelled";
export type Depth = "quick" | "standard" | "deep";
export type Audience = "general" | "business" | "academic";

export interface TokenPair {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  role: string;
}

export interface UserMe {
  id: string;
  email: string;
  display_name: string;
  workspaces: WorkspaceSummary[];
}

export interface ProjectItem {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface Page<T> {
  items: T[];
  next_cursor: string | null;
}

export interface ResearchListItem {
  id: string;
  question: string;
  status: JobStatus;
  project_id: string | null;
  current_stage: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface ResearchCreated {
  id: string;
  status: string;
  created_at: string;
}

export interface ResearchStatus {
  id: string;
  question: string;
  status: JobStatus;
  current_stage: string | null;
  progress: Record<string, unknown>;
  error_summary: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface Citation {
  citation_key: string;
  source_url: string;
  source_title: string | null;
  domain: string;
}

export interface ResearchReport {
  id: string;
  research_id: string;
  title: string;
  content: string;
  format: string;
  version: number;
  validation_status: string;
  citations: Citation[];
}

export interface SourceItem {
  id: string;
  url: string;
  title: string | null;
  domain: string;
  publication_date: string | null;
  extraction_status: string;
  retrieved_at: string;
}

export interface TaskItem {
  id: string;
  task_type: string;
  task_description: string;
  status: string;
  attempts: number;
  error_summary: string | null;
}

export interface StreamToken {
  token: string;
  expires_in: number;
}

export interface UsageBucket {
  key: string;
  searches: number;
  estimated_cost: number;
}

export interface UsageReport {
  totals: {
    searches: number;
    input_tokens: number;
    output_tokens: number;
    estimated_cost: number;
  };
  buckets: UsageBucket[];
}

export interface CreateResearchInput {
  question: string;
  context?: string | null;
  project_id?: string | null;
  configuration: {
    depth: Depth;
    report_format: "markdown";
    language: string;
    audience: Audience;
    domains_include: string[];
    domains_exclude: string[];
    max_sources: number;
    max_iterations: number;
  };
}
