"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { WorkCalendar } from "@/lib/workdays";

const Context = createContext<WorkCalendar>({});

/** The work calendar (working Saturdays, holidays) for every screen. */
export function WorkCalendarProvider({
  calendar,
  children,
}: {
  calendar: WorkCalendar;
  children: ReactNode;
}) {
  return <Context.Provider value={calendar}>{children}</Context.Provider>;
}

export function useWorkCalendar() {
  return useContext(Context);
}
