"use client";

import { Eye, EyeOff, Save, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveToolAction, suggestToolAction } from "@/app/(app)/tools/actions";
import { Button } from "@/components/ui/button";
import { ErrorText, Field, Input, Select, Textarea } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import type { Tool } from "@/server/tool-queries";

const PERIODS = ["month", "year", "one_time", "free"] as const;

/**
 * "Add tool" / "Edit tool" (HOD, Admin, Super Admin) or "Suggest a tool" (anyone in
 * the team). The password is write-only here: leave it empty to keep the saved one.
 */
export function ToolForm({
  mode,
  tool,
  teams,
  people,
  onClose,
}: {
  mode: "add" | "edit" | "suggest";
  tool?: Tool;
  teams: { id: string; name: string }[];
  people: { id: string; name: string; teamIds: string[] }[];
  onClose: () => void;
}) {
  const t = useTranslations("tools");
  const te = useTranslations("errors");
  const [teamId, setTeamId] = useState(tool?.teamId ?? teams[0]?.id ?? "");
  const [name, setName] = useState(tool?.name ?? "");
  const [website, setWebsite] = useState(tool?.website ?? "");
  const [plan, setPlan] = useState(tool?.plan ?? "");
  const [price, setPrice] = useState(tool?.priceAmount?.toString() ?? "");
  const [period, setPeriod] = useState<(typeof PERIODS)[number]>(tool?.pricePeriod ?? "month");
  const [renewal, setRenewal] = useState(tool?.renewalDate ?? "");
  const [seats, setSeats] = useState(tool?.seats?.toString() ?? "");
  const [ownerId, setOwnerId] = useState(tool?.ownerId ?? "");
  const [notes, setNotes] = useState(tool?.notes ?? "");
  const [reason, setReason] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const suggest = mode === "suggest";
  const number = (v: string) => (v.trim() === "" ? null : Number(v.replace(/,/g, "")));

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = suggest
        ? await suggestToolAction({ teamId, name, website, reason, priceAmount: number(price) })
        : await saveToolAction({
            id: tool?.id ?? null,
            teamId,
            name,
            website,
            plan,
            priceAmount: number(price),
            pricePeriod: period,
            renewalDate: renewal || null,
            seats: number(seats),
            ownerId: ownerId || null,
            notes,
            username,
            password,
          });
      if (result.ok) {
        toast.success(suggest ? t("suggested") : t("saved"));
        onClose();
      } else setError(te(`tool.${result.error}`));
    });
  }

  const teamPeople = people.filter((p) => p.teamIds.includes(teamId));

  return (
    <Sheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={suggest ? t("suggestTitle") : mode === "edit" ? t("editTitle") : t("addTitle")}
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        {teams.length > 1 && (
          <Field label={t("team")}>
            <Select value={teamId} onChange={(e) => setTeamId(e.target.value)}>
              {teams.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label={t("name")}>
          <Input
            required
            autoFocus
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Canva"
          />
        </Field>
        <Field label={t("website")}>
          <Input
            type="url"
            inputMode="url"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            placeholder="https://www.canva.com"
          />
        </Field>

        {suggest ? (
          <>
            <Field label={t("priceGuess")}>
              <Input
                inputMode="decimal"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="₹"
              />
            </Field>
            <Field label={t("whyTool")}>
              <Textarea
                value={reason}
                maxLength={1000}
                onChange={(e) => setReason(e.target.value)}
              />
            </Field>
          </>
        ) : (
          <>
            <Field label={t("plan")}>
              <Input
                maxLength={120}
                value={plan}
                onChange={(e) => setPlan(e.target.value)}
                placeholder="Pro"
              />
            </Field>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1.5 font-medium">{t("price")}</legend>
              <div className="grid grid-cols-4 gap-2">
                {PERIODS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={period === p}
                    onClick={() => setPeriod(p)}
                    className={cn(
                      "min-h-11 rounded-xl border px-1 text-sm font-semibold",
                      period === p
                        ? "border-ink bg-ink/10 text-ink"
                        : "border-line bg-surface text-muted hover:bg-sunken",
                    )}
                  >
                    {t(`periods.${p}`)}
                  </button>
                ))}
              </div>
              {period !== "free" && (
                <Input
                  inputMode="decimal"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="₹"
                  aria-label={t("amount")}
                />
              )}
            </fieldset>
            <div className="grid grid-cols-2 gap-2">
              <Field label={t("renewal")}>
                <Input type="date" value={renewal} onChange={(e) => setRenewal(e.target.value)} />
              </Field>
              <Field label={t("seatsLabel")}>
                <Input
                  inputMode="numeric"
                  value={seats}
                  onChange={(e) => setSeats(e.target.value)}
                />
              </Field>
            </div>
            <Field label={t("ownerLabel")}>
              <Select value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
                <option value="">—</option>
                {teamPeople.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>

            <fieldset className="flex flex-col gap-2 rounded-xl border border-line p-3">
              <legend className="px-1 font-medium">{t("loginTitle")}</legend>
              <p className="text-sm text-muted">
                {tool?.hasLogin ? t("loginKeep") : t("loginHint")}
              </p>
              <Field label={t("username")}>
                <Input
                  autoComplete="off"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </Field>
              <label className="flex flex-col gap-1.5 font-medium">
                {t("password")}
                <span className="flex gap-2">
                  <Input
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? t("hidePassword") : t("showPassword")}
                  >
                    {showPassword ? <EyeOff /> : <Eye />}
                  </Button>
                </span>
              </label>
            </fieldset>

            <Field label={t("notes")}>
              <Textarea
                value={notes}
                maxLength={2000}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t("notesPlaceholder")}
              />
            </Field>
          </>
        )}

        {error && <ErrorText>{error}</ErrorText>}
        <Button type="submit" size="lg" block disabled={pending || !name.trim() || !teamId}>
          {suggest ? <Send /> : <Save />}
          {suggest ? t("sendSuggestion") : t("save")}
        </Button>
      </form>
    </Sheet>
  );
}
