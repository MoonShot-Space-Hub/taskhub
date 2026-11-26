import { notFound } from "next/navigation";

/**
 * Assistant is off everywhere for now, not just hidden from the menu (owner,
 * 2026-11-26, twice: "drop ask assitant from everywhere there is no ai api so fix
 * this", then "you didnt remove ask assistant from everywhere"). Remove this guard
 * once there's a real AI API to turn the feature back on.
 */
export default function AssistantLayout() {
  notFound();
}
