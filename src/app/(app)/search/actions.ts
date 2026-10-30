"use server";

import { getCurrentEmployee } from "@/lib/session";
import { searchEverything, type SearchHit } from "@/server/search";

/** Search (Ctrl + K). Only reads; results are what this person may see. */
export async function searchAction(query: string): Promise<SearchHit[]> {
  if (typeof query !== "string") return [];
  const me = await getCurrentEmployee();
  try {
    return await searchEverything(query, me.id);
  } catch (error) {
    console.error("Search failed:", error);
    return [];
  }
}
