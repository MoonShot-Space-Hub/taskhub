import {
  BarChart3,
  Bell,
  Bot,
  CalendarDays,
  ChevronDown,
  Clock,
  FileText,
  FolderKanban,
  GraduationCap,
  House,
  Inbox,
  Info,
  KanbanSquare,
  LayoutGrid,
  ListChecks,
  MessageCircle,
  NotebookPen,
  Plus,
  Repeat,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  SquareCheckBig,
  Tag,
  UserRound,
  Users,
  Video,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { guideSections } from "@/lib/guide";
import { canManagePeople, hasCompanyView } from "@/lib/permissions";
import { getCurrentEmployee } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("guide"))("title") };
}

type Topic = { title: string; what: string; steps: string[]; tip?: string };

/** One icon per topic, so people can spot the part they need. */
const ICONS: Record<string, LucideIcon> = {
  screens: LayoutGrid,
  home: House,
  addTask: Plus,
  smartFill: Sparkles,
  myTasks: SquareCheckBig,
  updateTask: ListChecks,
  moreTime: Clock,
  askTeam: Send,
  labels: Tag,
  inbox: Inbox,
  calendar: CalendarDays,
  reminders: Bell,
  routine: Repeat,
  messages: MessageCircle,
  meetings: Video,
  notes: NotebookPen,
  projects: FolderKanban,
  trackers: KanbanSquare,
  docs: FileText,
  tools: Wrench,
  trainings: GraduationCap,
  assistant: Bot,
  me: UserRound,
  goodToKnow: Info,
  hodTeam: Users,
  hodApprovals: ShieldCheck,
  hodSetup: Settings2,
  leadersDashboard: BarChart3,
  leadersPeople: UserRound,
};

/**
 * "How to use MV Connect": short steps for every part of the app, for first-time users.
 * Everyone sees the everyday topics; HOD and leader topics show only to people who
 * have those powers. Each topic has an id, so other screens can link to /guide#<topic>.
 */
export default async function GuidePage() {
  const me = await getCurrentEmployee();
  const t = await getTranslations("guide");

  const sections = guideSections({
    isHod: me.leadTeamIds.length > 0,
    leader: hasCompanyView(me),
    managesPeople: canManagePeople(me),
  });
  const firstDay = t.raw("firstDay.steps") as string[];

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-bold lg:text-3xl">{t("title")}</h1>
        <p className="mt-1 text-muted">{t("intro")}</p>
      </header>

      <Card>
        <h2 className="text-lg font-bold">{t("firstDay.title")}</h2>
        <ol className="mt-3 flex flex-col gap-3">
          {firstDay.map((step, i) => (
            <li key={i} className="flex gap-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-ink text-sm font-bold text-ink-foreground">
                {i + 1}
              </span>
              <span className="pt-0.5">{step}</span>
            </li>
          ))}
        </ol>
      </Card>

      {sections.map((section) => (
        <section key={section.key} aria-labelledby={`guide-${section.key}`}>
          <h2
            id={`guide-${section.key}`}
            className="mb-2 px-1 text-sm font-bold tracking-wide text-muted uppercase"
          >
            {t(`sections.${section.key}` as "sections.start")}
          </h2>
          <div className="flex flex-col gap-2">
            {section.topics.map((key) => (
              <GuideTopic
                key={key}
                id={key}
                topic={t.raw(`topics.${key}`) as Topic}
                tipLabel={t("tipLabel")}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function GuideTopic({ id, topic, tipLabel }: { id: string; topic: Topic; tipLabel: string }) {
  const Icon = ICONS[id] ?? Info;
  return (
    <details
      id={id}
      className="group scroll-mt-20 rounded-2xl border border-line bg-surface shadow-xs"
    >
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-2xl px-4 py-3 focus-visible:ring-2 focus-visible:ring-ink focus-visible:outline-none [&::-webkit-details-marker]:hidden">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-ink/10 text-ink">
          <Icon className="size-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold">{topic.title}</span>
          <span className="block text-sm text-muted">{topic.what}</span>
        </span>
        <ChevronDown
          className="size-5 shrink-0 text-muted transition-transform group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <div className="border-t border-line px-4 pt-3 pb-4">
        <ol className="flex list-decimal flex-col gap-2 pl-6 marker:font-semibold marker:text-muted">
          {topic.steps.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
        {topic.tip && (
          <p className="mt-3 rounded-xl bg-paper p-3 text-sm">
            <strong>{tipLabel}:</strong> {topic.tip}
          </p>
        )}
      </div>
    </details>
  );
}
