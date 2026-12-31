"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Check,
  Copy,
  Loader2,
  MessageCircle,
  Send,
  Smartphone,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { SURFACE_CARD } from "@/components/ui/surface";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { isStudentActive } from "@/lib/students/status";
import { compareStudentRoll } from "@/lib/class-normalization";
import { buildSimSmsUri, buildWhatsAppUrl } from "@/lib/teacher-notify";
import type { PostgrestError } from "@supabase/supabase-js";
import { cn, sortByEnglishName } from "@/lib/utils";

type AudienceType =
  | "class_guardians"
  | "selected_students"
  | "teachers"
  | "staff"
  | "direct_phones";

interface SimpleClass {
  id: string;
  name: string;
}

interface SimplePerson {
  id: string;
  name: string;
  phone: string;
  subtitle?: string;
}

interface ComposeBroadcastTabProps {
  classes: SimpleClass[];
  schoolName: string;
  canMessageStaff: boolean;
  canDirectPhone?: boolean;
  onDispatched?: () => void;
}

const MESSAGE_TEMPLATES = [
  {
    id: "general",
    label: "General notice",
    body: "{school_name}: Dear guardian, please note an important update regarding {student_name}. Contact the school office for details.",
  },
  {
    id: "fee",
    label: "Fee reminder",
    body: "{school_name}: Dear guardian, kindly clear the pending monthly tuition fee for {student_name} ({class_name}) by the 10th of this month.",
  },
  {
    id: "meeting",
    label: "Guardian meeting",
    body: "{school_name}: Dear guardian, a parent-teacher meeting for {class_name} has been scheduled. Your presence is requested.",
  },
  {
    id: "holiday",
    label: "Holiday notice",
    body: "{school_name}: Academic classes will remain closed tomorrow. Regular classes will resume on the next working day.",
  },
  {
    id: "exam",
    label: "Exam reminder",
    body: "{school_name}: Upcoming examination schedule for {class_name} is now available on the Guardian Portal. Please ensure timely attendance.",
  },
] as const;

export function ComposeBroadcastTab({
  classes,
  schoolName,
  canMessageStaff,
  canDirectPhone = true,
  onDispatched,
}: ComposeBroadcastTabProps) {
  const supabase = useMemo(() => createClient(), []);
  const [audience, setAudience] = useState<AudienceType>("class_guardians");
  const [classId, setClassId] = useState<string>("all");
  const [peopleSearch, setPeopleSearch] = useState("");
  const [students, setStudents] = useState<SimplePerson[]>([]);
  const [teachers, setTeachers] = useState<SimplePerson[]>([]);
  const [staffList, setStaffList] = useState<SimplePerson[]>([]);
  const [loadingDirectory, setLoadingDirectory] = useState(false);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [directPhonesInput, setDirectPhonesInput] = useState("");
  const [messageText, setMessageText] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadDir = async () => {
      setLoadingDirectory(true);
      try {
        type StuDirRow = {
          id: string;
          name: string;
          roll: string | null;
          phone: string | null;
          status?: string | null;
          class_id: string | null;
          classes?: { name?: string | null } | Array<{ name?: string | null }> | null;
        };

        const [stuRes, tRes, stRes] = await Promise.all([
          fetchAllPages<StuDirRow>((from, to) =>
            supabase
              .from("students")
              .select("id, name, roll, phone, status, class_id, classes(name)")
              .order("name", { ascending: true })
              .range(from, to) as unknown as PromiseLike<{
              data: StuDirRow[] | null;
              error: PostgrestError | null;
            }>
          ),
          canMessageStaff
            ? supabase.from("teachers").select("id, name, phone, designation").order("name")
            : Promise.resolve({ data: [] }),
          canMessageStaff
            ? supabase.from("staffs").select("id, name, phone, designation").order("name")
            : Promise.resolve({ data: [] }),
        ]);

        if (!active) return;

        setStudents(
          (stuRes.data || [])
            .filter((s) => isStudentActive(s.status))
            .sort((a, b) => compareStudentRoll(a.roll, b.roll))
            .map((s) => {
              const cls = Array.isArray(s.classes) ? s.classes[0] : s.classes;
              return {
                id: s.id,
                name: s.name,
                phone: (s.phone || "").trim(),
                subtitle: [cls?.name, s.roll ? `Roll ${s.roll}` : null].filter(Boolean).join(" · "),
                classId: s.class_id || "",
              } as SimplePerson & { classId: string };
            })
        );

        setTeachers(
          sortByEnglishName(
            ((tRes.data || []) as Array<{ id: string; name: string; phone: string | null; designation?: string | null }>).map(
              (t) => ({
                id: t.id,
                name: t.name,
                phone: (t.phone || "").trim(),
                subtitle: t.designation || "Teacher",
              })
            )
          )
        );

        setStaffList(
          ((stRes.data || []) as Array<{ id: string; name: string; phone: string | null; designation?: string | null }>).map(
            (st) => ({
              id: st.id,
              name: st.name,
              phone: (st.phone || "").trim(),
              subtitle: st.designation || "Office Staff",
            })
          )
        );
      } finally {
        if (active) setLoadingDirectory(false);
      }
    };
    void loadDir();
    return () => {
      active = false;
    };
  }, [supabase, canMessageStaff]);

  useEffect(() => {
    setSelectedIds([]);
    setPeopleSearch("");
  }, [audience]);

  const parsedDirectPhones = useMemo(() => {
    return Array.from(
      new Set(
        directPhonesInput
          .split(/[\n,;]+/)
          .map((p) => p.trim())
          .filter((p) => p.replace(/\D/g, "").length >= 7)
      )
    );
  }, [directPhonesInput]);

  const activeDirectory: SimplePerson[] = useMemo(() => {
    const q = peopleSearch.trim().toLowerCase();
    let list: SimplePerson[] = [];
    if (audience === "selected_students" || audience === "class_guardians") {
      list = students.filter((s) => {
        if (classId !== "all") {
          const cid = (s as SimplePerson & { classId?: string }).classId;
          if (cid !== classId) return false;
        }
        return true;
      });
    } else if (audience === "teachers") {
      list = teachers;
    } else if (audience === "staff") {
      list = staffList;
    }

    if (!q) return list;
    return list.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q) ||
        (p.subtitle || "").toLowerCase().includes(q)
    );
  }, [audience, students, teachers, staffList, classId, peopleSearch]);

  const resolvedRecipients: SimplePerson[] = useMemo(() => {
    if (audience === "direct_phones") {
      return parsedDirectPhones.map((phone) => ({ id: phone, name: phone, phone }));
    }
    if (audience === "class_guardians") {
      return activeDirectory.filter((p) => p.phone.length >= 8);
    }
    if (audience === "selected_students") {
      return students.filter((s) => selectedIds.includes(s.id) && s.phone.length >= 8);
    }
    if (audience === "teachers") {
      const base = selectedIds.length > 0 ? teachers.filter((t) => selectedIds.includes(t.id)) : teachers;
      return base.filter((t) => t.phone.length >= 8);
    }
    const base = selectedIds.length > 0 ? staffList.filter((st) => selectedIds.includes(st.id)) : staffList;
    return base.filter((st) => st.phone.length >= 8);
  }, [audience, activeDirectory, parsedDirectPhones, students, teachers, staffList, selectedIds]);

  const sampleRecipient = resolvedRecipients[0];
  const previewText = useMemo(() => {
    const raw = messageText.trim();
    if (!raw) return "";
    const clsName =
      classId !== "all"
        ? classes.find((c) => c.id === classId)?.name || ""
        : sampleRecipient?.subtitle?.split(" · ")[0] || "Class";
    return raw
      .replace(/\{student_name\}/gi, sampleRecipient?.name || "Student Name")
      .replace(/\{class_name\}/gi, clsName)
      .replace(/\{school_name\}/gi, schoolName);
  }, [messageText, sampleRecipient, classId, classes, schoolName]);

  const charCount = previewText.length;
  const smsSegments = charCount === 0 ? 0 : Math.ceil(charCount / 160);

  const togglePerson = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const insertToken = (token: string) => {
    setMessageText((prev) => (prev ? `${prev} ${token}` : token));
  };

  const handleDispatch = async () => {
    if (!messageText.trim()) {
      toast.error("Please write a message before sending");
      return;
    }
    setSending(true);
    try {
      const payload: Record<string, unknown> = {
        audience,
        message: messageText.trim(),
      };
      if (audience === "class_guardians" && classId !== "all") {
        payload.class_id = classId;
      }
      if (audience === "selected_students") {
        payload.student_ids = selectedIds;
      }
      if (audience === "teachers" && selectedIds.length > 0) {
        payload.teacher_ids = selectedIds;
      }
      if (audience === "staff" && selectedIds.length > 0) {
        payload.staff_ids = selectedIds;
      }
      if (audience === "direct_phones") {
        payload.phones = parsedDirectPhones;
      }

      const res = await fetch("/api/administration/messages/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        message?: string;
        error?: string;
        data?: { sentCount?: number; failedCount?: number };
      };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to send message");
      }
      if ((json.data?.sentCount || 0) > 0) {
        toast.success(json.message || "Messages dispatched");
        setMessageText("");
      } else {
        toast.warning(json.message || "No SMS was delivered");
      }
      setConfirmOpen(false);
      onDispatched?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send messages");
    } finally {
      setSending(false);
    }
  };

  const handleCopyOne = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      toast.success("Message copied");
      setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1500);
    } catch {
      toast.error("Failed to copy");
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] gap-6 items-start">
      {/* Left: Composer */}
      <div className={cn(SURFACE_CARD, "p-5 sm:p-6 space-y-5")}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="compose-audience" className="text-[13px] font-semibold text-text-secondary">
              Recipient group
            </Label>
            <Select value={audience} onValueChange={(v) => setAudience(v as AudienceType)}>
              <SelectTrigger id="compose-audience">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="class_guardians">Class guardians</SelectItem>
                <SelectItem value="selected_students">Specific students</SelectItem>
                {canMessageStaff && <SelectItem value="teachers">Teachers</SelectItem>}
                {canMessageStaff && <SelectItem value="staff">Office staff</SelectItem>}
                {canDirectPhone && <SelectItem value="direct_phones">Direct phone numbers</SelectItem>}
              </SelectContent>
            </Select>
          </div>

          {(audience === "class_guardians" || audience === "selected_students") && (
            <div className="space-y-1.5">
              <Label htmlFor="compose-class" className="text-[13px] font-semibold text-text-secondary">
                Filter by class
              </Label>
              <Select value={classId} onValueChange={setClassId}>
                <SelectTrigger id="compose-class">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All classes</SelectItem>
                  {classes.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        {/* Specific Picker for Students / Teachers / Staff */}
        {(audience === "selected_students" || audience === "teachers" || audience === "staff") && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-[13px] font-semibold text-text-secondary">
                {audience === "selected_students"
                  ? "Select students"
                  : audience === "teachers"
                    ? "Select teachers (leave empty for all)"
                    : "Select office staff (leave empty for all)"}
              </Label>
              <span className="text-[12.5px] text-text-muted tabular-nums">
                {selectedIds.length} selected
              </span>
            </div>
            <Input
              value={peopleSearch}
              onChange={(e) => setPeopleSearch(e.target.value)}
              placeholder="Search by name or phone"
            />
            <div className="max-h-48 overflow-y-auto rounded-lg border border-border divide-y divide-border">
              {loadingDirectory ? (
                <div className="p-4 text-center text-xs text-text-muted">Loading directory...</div>
              ) : activeDirectory.length === 0 ? (
                <div className="p-4 text-center text-xs text-text-muted">No matching contacts</div>
              ) : (
                activeDirectory.slice(0, 80).map((person) => {
                  const checked = selectedIds.includes(person.id);
                  return (
                    <label
                      key={person.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-sm hover:bg-[var(--primary-pale)]/50 cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() => togglePerson(person.id)}
                        />
                        <span className="min-w-0">
                          <span className="block font-medium text-foreground truncate">
                            {person.name}
                          </span>
                          {person.subtitle && (
                            <span className="block text-[13px] text-text-muted truncate">
                              {person.subtitle}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="font-mono text-[13px] text-text-muted tabular-nums shrink-0">
                        {person.phone || "No phone"}
                      </span>
                    </label>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Direct Phone Entry */}
        {audience === "direct_phones" && (
          <div className="space-y-1.5">
            <Label htmlFor="direct-phones" className="text-[13px] font-semibold text-text-secondary">
              Phone numbers
            </Label>
            <Textarea
              id="direct-phones"
              rows={3}
              value={directPhonesInput}
              onChange={(e) => setDirectPhonesInput(e.target.value)}
              placeholder="Enter 11-digit mobile numbers separated by commas or new lines"
            />
            <p className="text-[13px] text-text-muted tabular-nums">
              {parsedDirectPhones.length} valid{" "}
              {parsedDirectPhones.length === 1 ? "number" : "numbers"} detected
            </p>
          </div>
        )}

        {/* Quick Templates */}
        <div className="space-y-2">
          <Label className="text-[13px] font-semibold text-text-secondary">Quick templates</Label>
          <div className="flex flex-wrap gap-1.5">
            {MESSAGE_TEMPLATES.map((tpl) => (
              <Button
                key={tpl.id}
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setMessageText(tpl.body)}
                className="h-8 text-[12.5px]"
              >
                {tpl.label}
              </Button>
            ))}
          </div>
        </div>

        {/* Message Body */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="compose-message-body" className="text-[13px] font-semibold text-text-secondary">
              Message text
            </Label>
            <span className="text-[13px] text-text-muted tabular-nums">
              {charCount} chars · {smsSegments} SMS {smsSegments === 1 ? "part" : "parts"}
            </span>
          </div>
          <Textarea
            id="compose-message-body"
            rows={5}
            value={messageText}
            onChange={(e) => setMessageText(e.target.value)}
            placeholder="Write an English institutional message..."
          />
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="text-[13px] text-text-muted">Insert variable:</span>
            {["{school_name}", "{student_name}", "{class_name}"].map((tok) => (
              <button
                key={tok}
                type="button"
                onClick={() => insertToken(tok)}
                className="rounded-md border border-border bg-surface-sunken px-2 py-0.5 font-mono text-[13px] text-text-secondary hover:border-primary/50 hover:text-primary transition-colors cursor-pointer"
              >
                {tok}
              </button>
            ))}
          </div>
        </div>

        {/* Footer Action */}
        <div className="pt-3 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-[13px] text-text-secondary tabular-nums">
            Ready for <span className="font-semibold text-foreground">{Math.min(resolvedRecipients.length, 200)}</span>{" "}
            {resolvedRecipients.length === 1 ? "recipient" : "recipients"} with phone numbers
          </p>
          <Button
            type="button"
            disabled={sending || resolvedRecipients.length === 0 || !messageText.trim()}
            onClick={() => setConfirmOpen(true)}
            className="gap-1.5"
          >
            {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            Send via SMS gateway
          </Button>
        </div>
      </div>

      {/* Right: Live Preview & Manual SIM / WhatsApp Queue */}
      <div className="space-y-4">
        <div className={cn(SURFACE_CARD, "p-5 space-y-3")}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-foreground">Message preview</h3>
            <Badge variant="outline" className="text-[13px]">
              English SMS
            </Badge>
          </div>
          <div className="rounded-lg bg-surface-sunken border border-border p-3.5 text-[13.5px] leading-relaxed text-foreground whitespace-pre-wrap break-words min-h-[84px]">
            {previewText || (
              <span className="text-text-muted">
                Preview appears here as you type or pick a template.
              </span>
            )}
          </div>
        </div>

        <div className={cn(SURFACE_CARD, "overflow-hidden")}>
          <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="size-4 text-text-muted" />
              <h3 className="text-sm font-semibold text-foreground">Direct SIM &amp; WhatsApp</h3>
            </div>
            <span className="text-[13px] text-text-muted tabular-nums">
              {resolvedRecipients.length}
            </span>
          </div>

          {resolvedRecipients.length === 0 ? (
            <div className="p-5 text-center text-[13px] text-text-muted">
              Choose a recipient group to send individually via WhatsApp or Mobile SIM SMS.
            </div>
          ) : (
            <div className="divide-y divide-border max-h-[360px] overflow-y-auto">
              {resolvedRecipients.slice(0, 40).map((person) => {
                const personalized = (messageText.trim() || "")
                  .replace(/\{student_name\}/gi, person.name)
                  .replace(/\{class_name\}/gi, person.subtitle?.split(" · ")[0] || "")
                  .replace(/\{school_name\}/gi, schoolName);
                const waUrl = personalized ? buildWhatsAppUrl(person.phone, personalized) : "";
                const smsUri = personalized ? buildSimSmsUri(person.phone, personalized) : "";

                return (
                  <div key={person.id} className="px-4 py-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-medium text-foreground truncate">
                        {person.name}
                      </p>
                      <p className="text-[13px] font-mono text-text-muted tabular-nums">
                        {person.phone}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {waUrl ? (
                        <Button
                          asChild
                          size="sm"
                          variant="outline"
                          className="h-8 px-2"
                          title="Open in WhatsApp"
                        >
                          <a href={waUrl} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${person.name}`}>
                            <MessageCircle className="size-3.5" />
                          </a>
                        </Button>
                      ) : (
                        <Button type="button" size="sm" variant="outline" disabled aria-label={`WhatsApp unavailable for ${person.name}`} className="h-8 px-2">
                          <MessageCircle className="size-3.5" />
                        </Button>
                      )}
                      {smsUri ? (
                        <Button
                          asChild
                          size="sm"
                          variant="outline"
                          className="h-8 px-2"
                          title="Open in Mobile SIM SMS"
                        >
                          <a href={smsUri} aria-label={`SIM SMS ${person.name}`}>
                            <Smartphone className="size-3.5" />
                          </a>
                        </Button>
                      ) : (
                        <Button type="button" size="sm" variant="outline" disabled aria-label={`SIM SMS unavailable for ${person.name}`} className="h-8 px-2">
                          <Smartphone className="size-3.5" />
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={!personalized}
                        onClick={() => void handleCopyOne(person.id, personalized)}
                        className="h-8 px-2"
                        title="Copy message"
                        aria-label={`Copy message for ${person.name}`}
                      >
                        {copiedId === person.id ? (
                          <Check className="size-3.5 text-[var(--success-text)]" />
                        ) : (
                          <Copy className="size-3.5" />
                        )}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!sending) setConfirmOpen(open);
        }}
        title={`Send SMS to ${Math.min(resolvedRecipients.length, 200)} ${resolvedRecipients.length === 1 ? "recipient" : "recipients"}`}
        description="Messages will be dispatched through the configured SMS gateway and recorded in the Delivery Log. Standard gateway charges apply."
        confirmLabel="Send messages"
        loading={sending}
        onConfirm={() => void handleDispatch()}
      />
    </div>
  );
}
