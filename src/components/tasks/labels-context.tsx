"use client";

import { createContext, use, useMemo, type ReactNode } from "react";
import type { Label } from "@/lib/tasks/model";

const Ctx = createContext<Map<string, Label>>(new Map());

/** Lets task cards on a page show their labels without passing them down every level. */
export function LabelsProvider({ labels, children }: { labels: Label[]; children: ReactNode }) {
  const map = useMemo(() => new Map(labels.map((l) => [l.id, l])), [labels]);
  return <Ctx value={map}>{children}</Ctx>;
}

/** The labels of a task, in A → Z order (archived ones are left out). */
export function useTaskLabels(labelIds: string[] | undefined): Label[] {
  const map = use(Ctx);
  return (labelIds ?? [])
    .map((id) => map.get(id))
    .filter((l): l is Label => Boolean(l))
    .sort((a, b) => a.name.localeCompare(b.name));
}
