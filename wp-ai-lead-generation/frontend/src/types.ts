export type Temperature = "hot" | "warm" | "cold";
export type Status = "new" | "contacted" | "qualified" | "converted" | "lost";
export type Intent = "sales" | "support" | "refund" | "complaint" | "other";

export interface Reason {
  signal: string;
  label: string;
  points: number;
  evidence?: string;
}

export interface Lead {
  id: number;
  phone: string | null;
  phone10: string;
  wa_id: string | null;
  name: string | null;
  email: string | null;
  city: string | null;
  course_interest: string | null;
  program_code: string | null;
  detected_programs: string[] | null;
  source: "whatsapp" | "import" | "manual";
  source_detail: string | null;
  is_student: boolean;
  student_courses: string | null;
  status: Status;
  temperature: Temperature | null;
  model_temperature: Temperature | null;
  manual_temperature: Temperature | null;
  score: number | null;
  buy_probability: number | null;
  team_label: "good" | "bad" | null;
  team_label_by: string | null;
  ai_summary: AiSummary | null;
  ai_summary_at: string | null;
  intent: Intent | null;
  bot_temperature: string | null;
  message_count: number;
  last_message_at: string | null;
  notes: string | null;
  assigned_to: string | null;
  scored_at: string | null;
  created_at: string;
}

export interface LeadDetail extends Lead {
  score_reasons: Reason[] | null;
  score_model: string | null;
  messages: { direction: "in" | "out"; msg_type: string; content: string | null; created_at: string }[];
  requests: { type: string; question: string | null; free_time: string | null; capital: string | null; callback_status: string | null; created_at: string }[];
}

export interface Stats {
  bot_users: number;
  bot_users_7d: number;
  enrolled_students: number;
  enrollments: number;
  leads_total: number;
  leads_prospects: number;
  leads_students: number;
  leads_new_7d: number;
  converted: number;
  last_scored_at: string | null;
  by_temperature: Partial<Record<Temperature | "unscored", number>>;
  by_intent: Record<string, number>;
  by_status: Record<string, number>;
  by_source: Record<string, number>;
  leads_by_program: { program: string; hot: number; warm: number; cold: number; unscored: number }[];
  students_by_program: { program: string; people: number }[];
  daily_new_leads: { day: string; whatsapp: number; import: number }[];
  model: ModelInfo;
}

export type AiStage = "just_browsing" | "interested" | "ready_to_buy" | "trying_to_pay" | "existing_customer" | "not_interested" | "spam_or_unrelated";

export interface AiSummary {
  summary?: string;
  what_they_want?: string;
  stage?: AiStage;
  is_real_lead?: boolean;
  programs?: string[];
  objections?: string[];
  urgency?: "low" | "medium" | "high";
  language?: string;
  next_step?: string;
  error?: string;
}

export interface LabelModelInfo {
  voters: { name: string; label: string; coverage: number; accuracy: number }[];
  prior: number;
  chats: number;
  known_outcomes: number;
}

export interface ModelMeta {
  trained_at?: string;
  n_examples?: number;
  n_gold?: number;
  label_counts?: Record<string, number>;
  candidates?: Record<string, { auc: number; avg_precision: number; gold_auc?: number }>;
  chosen?: string;
  selected_by?: string;
  label_model?: LabelModelInfo;
}

export interface ModelInfo {
  ready: boolean;
  version: string;
  ml_max_points: number;
  meta: ModelMeta;
  last_run: { at?: string; scored?: number; seconds?: number; temperatures?: Record<string, number> };
}

export interface Student {
  id: number;
  name: string | null;
  phone: string | null;
  phone10: string;
  email: string | null;
  city: string | null;
  source: string | null;
  created_at: string;
  purchases: number;
  courses: string | null;
  first_purchase: string | null;
  last_purchase: string | null;
  lead_id: number | null;
  temperature: Temperature | null;
  last_message_at: string | null;
}

export interface StudentList {
  total: number;
  items: Student[];
  totals: { students: number; purchases: number; added_here: number; chatted_on_whatsapp: number };
}

export interface StudentDetail {
  person: { id: number; full_name: string | null; mobile: string | null; email: string | null; city: string | null; state: string | null; source: string | null; notes: string | null; created_at: string };
  purchases: { program_code: string | null; program_name: string | null; batch: string | null; purchase_date: string | null; amount_paid_inr: number | null; notes: string | null }[];
  lead: { id: number; temperature: Temperature | null; score: number | null; intent: Intent | null; last_message_at: string | null } | null;
}

export interface StudentImportRow {
  row: number;
  name: string | null;
  phone: string | null;
  course: string | null;
  program_code: string | null;
  purchase_date: string | null;
  amount: number | null;
  result: "new_student" | "new_course" | "already_enrolled" | "already_student" | "duplicate_in_file" | "invalid";
  existing_courses: string | null;
}

export interface StudentImportResult {
  dry_run: boolean;
  summary: { total_rows: number; new_students: number; new_courses: number; already_enrolled: number; duplicate_rows: number; invalid_rows: number };
  rows: StudentImportRow[];
  people_added?: number;
  purchases_added?: number;
}

export interface ImportRow {
  row: number;
  name: string | null;
  phone: string | null;
  email: string | null;
  course: string | null;
  program_code: string | null;
  result: "new_lead" | "existing_student" | "already_lead" | "duplicate_in_file" | "invalid";
  student_courses: string | null;
}

export interface ImportResult {
  dry_run: boolean;
  import_id: number | null;
  summary: { total_rows: number; new_leads: number; existing_students: number; already_leads: number; duplicate_rows: number; invalid_rows: number };
  rows: ImportRow[];
}
