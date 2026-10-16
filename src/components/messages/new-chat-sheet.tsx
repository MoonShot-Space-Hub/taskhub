"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { createGroupAction } from "@/app/(app)/messages/actions";
import { useTaskSheet } from "@/components/tasks/task-sheet-provider";
import { Button } from "@/components/ui/button";
import { Checkbox, ErrorText, Field, Input } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";

/** Pick one person (direct chat) or several people and a name (group). */
export function NewChatSheet({ mode, onClose }: { mode: "person" | "group"; onClose: () => void }) {
  const t = useTranslations("messages");
  const te = useTranslations("errors");
  const router = useRouter();
  const { contacts } = useTaskSheet();
  const [query, setQuery] = useState("");
  const [title, setTitle] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const people = useMemo(
    () =>
      contacts
        .filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()))
        .map((p) => [p.id, p.name] as const),
    [contacts, query],
  );

  function createGroup() {
    setError(null);
    startTransition(async () => {
      const result = await createGroupAction(title, picked);
      if (result.ok && result.id) {
        onClose();
        router.push(`/messages/${result.id}`);
      } else if (!result.ok) {
        setError(te(`chat.${result.error}`));
      }
    });
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={mode === "person" ? t("newChat") : t("newGroup")}
    >
      <div className="flex flex-col gap-4">
        {mode === "group" && (
          <Field label={t("groupName")}>
            <Input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
          </Field>
        )}
        <label className="relative block">
          <span className="sr-only">{t("searchPeople")}</span>
          <Search className="absolute top-3.5 left-3 size-5 text-muted" aria-hidden />
          <Input
            type="search"
            autoFocus={mode === "person"}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("searchPeople")}
            className="pl-10"
          />
        </label>
        <ul className="max-h-[45dvh] overflow-y-auto rounded-xl border border-line">
          {people.map(([id, name]) =>
            mode === "person" ? (
              <li key={id} className="border-b border-line last:border-b-0">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    router.push(`/messages/dm/${id}`);
                  }}
                  className="flex min-h-12 w-full items-center px-4 text-left font-medium hover:bg-sunken"
                >
                  {name}
                </button>
              </li>
            ) : (
              <li key={id} className="border-b border-line px-4 last:border-b-0">
                <Checkbox
                  label={name}
                  checked={picked.includes(id)}
                  onChange={() =>
                    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
                  }
                />
              </li>
            ),
          )}
        </ul>
        {error && <ErrorText>{error}</ErrorText>}
        {mode === "group" && (
          <Button
            size="lg"
            block
            disabled={pending || !title.trim() || picked.length === 0}
            onClick={createGroup}
          >
            {t("createGroup", { count: picked.length })}
          </Button>
        )}
      </div>
    </Sheet>
  );
}
