export type TaskStatus = "todo" | "in_progress" | "done";
export type TaskPriority = "low" | "medium" | "high" | "urgent";

export type Profile = {
  id: string;
  email: string;
  full_name: string;
};

export type Team = {
  id: string;
  name: string;
};

export type TeamMember = {
  user_id: string;
  role: "owner" | "member";
  joined_at: string;
  profile: Profile;
};

export type TeamInvite = {
  id: string;
  email: string;
  created_at: string;
};

export type Project = {
  id: string;
  team_id: string;
  name: string;
  description: string;
  color: string;
  created_at: string;
};

export type Task = {
  id: string;
  project_id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  assignee_id: string | null;
  due_date: string | null;
  position: number;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
};

export const STATUSES: { value: TaskStatus; label: string }[] = [
  { value: "todo", label: "To do" },
  { value: "in_progress", label: "In progress" },
  { value: "done", label: "Done" },
];

export const PRIORITIES: { value: TaskPriority; label: string }[] = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "urgent", label: "Urgent" },
];

export const PROJECT_COLORS = ["indigo", "emerald", "amber", "rose", "sky", "violet"] as const;
