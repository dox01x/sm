"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Archive,
  ArchiveRestore,
  Loader2,
  MessageCircle,
  MessageSquare,
  Plus,
  Search,
  Send,
  Smartphone,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { EmptyState } from "@/components/ui/empty-state";
import { SURFACE_CARD } from "@/components/ui/surface";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { isStudentActive } from "@/lib/students/status";
import { buildSimSmsUri, buildWhatsAppUrl } from "@/lib/teacher-notify";
import type { PostgrestError } from "@supabase/supabase-js";
import { cn } from "@/lib/utils";

interface ThreadItem {
  id: string;
  subject: string;
  last_message_at: string;
  unread_count: number;
  message_count: number;
  last_preview?: string;
  status: "open" | "archived";
  teachers?: { id?: string; name: string } | null;
  students?: {
    id?: string;
    name: string;
    student_id?: string | null;
    roll?: string | null;
    phone?: string | null;
  } | null;
  classes?: { id?: string; name: string } | null;
}

interface ThreadMessage {
  id: string;
  sender_type: string;
  sender_name: string;
  body: string;
  created_at: string;
}

interface StudentOption {
  id: string;
  name: string;
  roll: string | null;
  class_id: string | null;
  phone: string | null;
  class_name: string;
}

interface ConversationsTabProps {
  classes: Array<{ id: string; name: string }>;
  teachers: Array<{ id: string; name: string }>;
  openNewDialogSignal?: number;
  onStatsRefresh?: () => void;
}

export function ConversationsTab({
  classes,
  teachers,
  openNewDialogSignal = 0,
  onStatsRefresh,
}: ConversationsTabProps) {
  const supabase = useMemo(() => createClient(), []);
  const [teacherId, setTeacherId] = useState("all");
  const [classId, setClassId] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"open" | "archived">("open");
  const [search, setSearch] = useState("");

  const [threads, setThreads] = useState<ThreadItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeThread, setActiveThread] = useState<ThreadItem | null>(null);
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [replyText, setReplyText] = useState("");
  const [replyAlsoSms, setReplyAlsoSms] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);
  const [togglingArchive, setTogglingArchive] = useState(false);

  // Start New Conversation dialog state
  const [newOpen, setNewOpen] = useState(false);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [newClassFilter, setNewClassFilter] = useState("all");
  const [newStudentSearch, setNewStudentSearch] = useState("");
  const [newStudentId, setNewStudentId] = useState("");
  const [newTeacherId, setNewTeacherId] = useState("office");
  const [newSubject, setNewSubject] = useState("");
  const [newBody, setNewBody] = useState("");
  const [newAlsoSms, setNewAlsoSms] = useState(false);
  const [creatingThread, setCreatingThread] = useState(false);

  useEffect(() => {
    if (openNewDialogSignal > 0) {
      setNewOpen(true);
    }
  }, [openNewDialogSignal]);

  const loadThreads = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set("status", statusFilter);
      if (teacherId !== "all") qs.set("teacher_id", teacherId);
      if (classId !== "all") qs.set("class_id", classId);
      if (search.trim()) qs.set("q", search.trim());
      const res = await fetch(`/api/administration/messages?${qs.toString()}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        threads?: ThreadItem[];
        error?: string;
      };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load conversations");
      }
      setThreads(json.threads ?? []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load conversations");
    } finally {
      setLoading(false);
    }
  }, [teacherId, classId, statusFilter, search]);

  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  useEffect(() => {
    if (!newOpen || students.length > 0) return;
    let active = true;
    const loadStu = async () => {
      setLoadingStudents(true);
      try {
        type StuRow = {
          id: string;
          name: string;
          roll: string | null;
          status?: string | null;
          class_id: string | null;
          phone: string | null;
          classes?: { name?: string | null } | Array<{ name?: string | null }> | null;
        };
        const { data } = await fetchAllPages<StuRow>((from, to) =>
          supabase
            .from("students")
            .select("id, name, roll, status, class_id, phone, classes(name)")
            .order("name", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: StuRow[] | null;
            error: PostgrestError | null;
          }>
        );
        if (!active) return;
        setStudents(
          (data || [])
            .filter((s) => isStudentActive(s.status))
            .map((s) => {
              const cls = Array.isArray(s.classes) ? s.classes[0] : s.classes;
              return {
                id: s.id,
                name: s.name,
                roll: s.roll,
                class_id: s.class_id,
                phone: s.phone,
                class_name: cls?.name || "",
              };
            })
        );
      } finally {
        if (active) setLoadingStudents(false);
      }
    };
    void loadStu();
    return () => {
      active = false;
    };
  }, [newOpen, students.length, supabase]);

  const filteredStudents = useMemo(() => {
    const q = newStudentSearch.trim().toLowerCase();
    return students.filter((s) => {
      if (newClassFilter !== "all" && s.class_id !== newClassFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.roll || "").toLowerCase().includes(q) ||
        (s.phone || "").toLowerCase().includes(q)
      );
    });
  }, [students, newClassFilter, newStudentSearch]);

  const selectThread = async (t: ThreadItem) => {
    setActiveThread(t);
    setLoadingMessages(true);
    try {
      const res = await fetch(
        `/api/administration/messages?thread_id=${encodeURIComponent(t.id)}`,
        { cache: "no-store" }
      );
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        messages?: ThreadMessage[];
        error?: string;
      };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load thread messages");
      }
      setMessages(json.messages ?? []);
      setThreads((prev) => prev.map((x) => (x.id === t.id ? { ...x, unread_count: 0 } : x)));
      onStatsRefresh?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load messages");
    } finally {
      setLoadingMessages(false);
    }
  };

  const handleCreateThread = async () => {
    if (!newStudentId) {
      toast.error("Please select a student");
      return;
    }
    if (newSubject.trim().length < 2 || !newBody.trim()) {
      toast.error("Subject and message are required");
      return;
    }
    setCreatingThread(true);
    try {
      const res = await fetch("/api/administration/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_thread",
          student_id: newStudentId,
          teacher_id: newTeacherId === "office" ? null : newTeacherId,
          subject: newSubject.trim(),
          body: newBody.trim(),
          also_send_sms: newAlsoSms,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        thread?: ThreadItem;
        message?: ThreadMessage;
        smsDispatched?: boolean;
        error?: string;
      };
      if (!res.ok || !json.success || !json.thread) {
        throw new Error(json.error || "Failed to start conversation");
      }
      setThreads((prev) => [json.thread!, ...prev]);
      setActiveThread(json.thread);
      setMessages(json.message ? [json.message] : []);
      setStatusFilter("open");
      setNewOpen(false);
      setNewStudentId("");
      setNewSubject("");
      setNewBody("");
      setNewAlsoSms(false);
      toast.success(
        json.smsDispatched
          ? "Conversation started and SMS copy sent to guardian"
          : "Conversation started â€” visible in the Guardian Portal"
      );
      onStatsRefresh?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to start conversation");
    } finally {
      setCreatingThread(false);
    }
  };

  const handleSendReply = async () => {
    if (!activeThread || !replyText.trim()) return;
    setSendingReply(true);
    try {
      const res = await fetch("/api/administration/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reply",
          thread_id: activeThread.id,
          body: replyText.trim(),
          also_send_sms: replyAlsoSms,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        message?: ThreadMessage;
        smsDispatched?: boolean;
        error?: string;
      };
      if (!res.ok || !json.success || !json.message) {
        throw new Error(json.error || "Failed to send reply");
      }
      setMessages((prev) => [...prev, json.message!]);
      setThreads((prev) =>
        prev.map((x) =>
          x.id === activeThread.id
            ? {
                ...x,
                message_count: x.message_count + 1,
                last_message_at: json.message!.created_at,
                last_preview: json.message!.body.slice(0, 120),
              }
            : x
        )
      );
      setReplyText("");
      toast.success(json.smsDispatched ? "Reply posted and SMS sent" : "Reply posted");
      onStatsRefresh?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send reply");
    } finally {
      setSendingReply(false);
    }
  };

  const handleToggleArchive = async () => {
    if (!activeThread) return;
    const nextStatus = activeThread.status === "open" ? "archived" : "open";
    setTogglingArchive(true);
    try {
      const res = await fetch("/api/administration/messages", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ thread_id: activeThread.id, status: nextStatus }),
      });
      const json = (await res.json().catch(() => ({}))) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to update conversation");
      }
      toast.success(nextStatus === "archived" ? "Conversation archived" : "Conversation reopened");
      setActiveThread(null);
      setMessages([]);
      await loadThreads();
      onStatsRefresh?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update conversation");
    } finally {
      setTogglingArchive(false);
    }
  };

  const activeGuardianPhone = (activeThread?.students?.phone || "").trim();
  const activeWaUrl = activeGuardianPhone
    ? buildWhatsAppUrl(activeGuardianPhone, `Regarding ${activeThread?.subject || "your child"}: `)
    : "";
  const activeSimUrl = activeGuardianPhone
    ? buildSimSmsUri(activeGuardianPhone, `Regarding ${activeThread?.subject || "your child"}: `)
    : "";

  return (
    <div className="space-y-4">
      {/* Filter & Start Conversation Bar */}
      <div className={cn(SURFACE_CARD, "p-4 flex flex-col lg:flex-row lg:items-center gap-3")}>
        <div className="relative flex-1 min-w-[200px]">
          <Search className="size-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search subject, student, roll, or teacher"
            className="pl-9"
          />
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2.5">
          <Select value={teacherId} onValueChange={setTeacherId}>
            <SelectTrigger className="sm:w-44">
              <SelectValue placeholder="All teachers" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All teachers</SelectItem>
              {teachers.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={classId} onValueChange={setClassId}>
            <SelectTrigger className="sm:w-40">
              <SelectValue placeholder="All classes" />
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

        <div className="flex items-center justify-between sm:justify-end gap-2.5">
          <SegmentedControl<"open" | "archived">
            ariaLabel="Conversation status"
            size="sm"
            options={[
              { value: "open", label: "Open" },
              { value: "archived", label: "Archived" },
            ]}
            value={statusFilter}
            onValueChange={(v) => {
              setStatusFilter(v);
              setActiveThread(null);
            }}
          />

          <Button
            type="button"
            size="sm"
            onClick={() => setNewOpen(true)}
            className="gap-1.5 shrink-0 h-9"
          >
            <Plus className="size-4" />
            Start conversation
          </Button>
        </div>
      </div>

      {/* Inbox Split Pane or Empty State */}
      {!loading && threads.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title={statusFilter === "archived" ? "No archived conversations" : "No open conversations yet"}
          description={
            statusFilter === "archived"
              ? "Archived teacher and guardian threads will appear here."
              : "Start a conversation with a guardian here, or guardians can send messages directly from the Guardian Portal."
          }
          action={
            statusFilter === "open"
              ? {
                  label: "Start conversation",
                  icon: Plus,
                  onClick: () => setNewOpen(true),
                }
              : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)] gap-6 items-start">
          {/* Thread List */}
          <div className={cn(SURFACE_CARD, "divide-y divide-border overflow-hidden max-h-[600px] overflow-y-auto")}>
            {loading ? (
              <div className="p-6 text-center text-sm text-text-muted">Loading conversations...</div>
            ) : (
              threads.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => void selectThread(t)}
                  className={cn(
                    "w-full text-left p-4 transition-colors cursor-pointer hover:bg-[var(--primary-pale)]/60 dark:hover:bg-[var(--accent)]/40",
                    activeThread?.id === t.id && "bg-[var(--accent)]/70"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-foreground truncate">{t.subject}</p>
                    {t.unread_count > 0 && (
                      <Badge variant="default" className="tabular-nums shrink-0 text-[13px]">
                        {t.unread_count}
                      </Badge>
                    )}
                  </div>
                  <p className="text-[12.5px] text-text-secondary mt-1 truncate">
                    {t.students?.name || "Student"}
                    {t.classes?.name ? ` (${t.classes.name})` : ""} Â· {t.teachers?.name || "School Office"}
                  </p>
                  {t.last_preview && (
                    <p className="text-[12.5px] text-text-muted mt-1 line-clamp-1">
                      {t.last_preview}
                    </p>
                  )}
                  <div className="flex items-center justify-between text-[13px] text-text-muted mt-1.5 tabular-nums">
                    <span>
                      {t.message_count} {t.message_count === 1 ? "message" : "messages"}
                    </span>
                    <span>{new Date(t.last_message_at).toLocaleDateString("en-GB")}</span>
                  </div>
                </button>
              ))
            )}
          </div>

          {/* Active Thread View */}
          <div className={cn(SURFACE_CARD, "flex flex-col min-h-[480px] overflow-hidden")}>
            {!activeThread ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2">
                <MessageSquare className="size-8 text-text-muted/60" />
                <p className="text-sm font-medium text-foreground">Select a conversation</p>
                <p className="text-[13px] text-text-secondary max-w-sm">
                  Choose a thread from the left to read guardian messages and post a reply, or start a new conversation.
                </p>
              </div>
            ) : (
              <>
                <div className="p-4 sm:px-5 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold text-foreground truncate">
                      {activeThread.subject}
                    </h2>
                    <p className="text-[13px] text-text-secondary truncate">
                      {activeThread.students?.name || "Guardian"}
                      {activeThread.classes?.name ? ` Â· ${activeThread.classes.name}` : ""}
                      {activeThread.students?.roll ? ` Â· Roll ${activeThread.students.roll}` : ""}
                      {activeThread.teachers?.name ? ` Â· ${activeThread.teachers.name}` : " Â· School Office"}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {activeWaUrl && (
                      <Button asChild size="sm" variant="outline" className="h-8 px-2.5 gap-1 text-[12.5px]">
                        <a href={activeWaUrl} target="_blank" rel="noopener noreferrer">
                          <MessageCircle className="size-3.5" />
                          WhatsApp
                        </a>
                      </Button>
                    )}
                    {activeSimUrl && (
                      <Button asChild size="sm" variant="outline" className="h-8 px-2" title="Mobile SIM SMS">
                        <a href={activeSimUrl} aria-label="Send SIM SMS">
                          <Smartphone className="size-3.5" />
                        </a>
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={togglingArchive}
                      onClick={() => void handleToggleArchive()}
                      className="h-8 px-2.5 gap-1 text-[12.5px]"
                    >
                      {activeThread.status === "open" ? (
                        <>
                          <Archive className="size-3.5" />
                          Archive
                        </>
                      ) : (
                        <>
                          <ArchiveRestore className="size-3.5" />
                          Reopen
                        </>
                      )}
                    </Button>
                  </div>
                </div>

                <div className="flex-1 p-4 sm:p-5 space-y-3 overflow-y-auto max-h-[420px]">
                  {loadingMessages ? (
                    <div className="py-12 text-center text-sm text-text-muted">Loading messages...</div>
                  ) : (
                    messages.map((m) => {
                      const isStaff = m.sender_type === "admin" || m.sender_type === "teacher";
                      return (
                        <div
                          key={m.id}
                          className={cn("flex flex-col", isStaff ? "items-end" : "items-start")}
                        >
                          <span className="text-[13px] text-text-muted mb-1 tabular-nums">
                            {m.sender_name} Â· {new Date(m.created_at).toLocaleString("en-GB")}
                          </span>
                          <div
                            className={cn(
                              "max-w-[82%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed border border-border whitespace-pre-wrap break-words",
                              isStaff
                                ? "bg-[var(--accent)] text-[var(--accent-foreground)]"
                                : "bg-surface-sunken text-foreground"
                            )}
                          >
                            {m.body}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="p-4 border-t border-border space-y-2.5">
                  <div className="flex items-end gap-2">
                    <Textarea
                      rows={2}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Write a reply..."
                    />
                    <Button
                      type="button"
                      onClick={() => void handleSendReply()}
                      disabled={sendingReply || !replyText.trim()}
                      className="gap-1.5 shrink-0 h-10"
                    >
                      {sendingReply ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Send className="size-4" />
                      )}
                      Send
                    </Button>
                  </div>

                  {activeGuardianPhone && (
                    <label className="inline-flex items-center gap-2 text-[12.5px] text-text-secondary cursor-pointer select-none">
                      <Checkbox
                        checked={replyAlsoSms}
                        onCheckedChange={(v) => setReplyAlsoSms(v === true)}
                      />
                      <span>
                        Also send SMS copy to guardian (<span className="font-mono">{activeGuardianPhone}</span>)
                      </span>
                    </label>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Start New Conversation Dialog */}
      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Start conversation</DialogTitle>
            <DialogDescription>
              Start a two-way message thread with a student&apos;s guardian. They can read and reply from the Guardian Portal.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="new-thread-class" className="text-[13px] font-semibold">
                  Filter class
                </Label>
                <Select value={newClassFilter} onValueChange={setNewClassFilter}>
                  <SelectTrigger id="new-thread-class">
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

              <div className="space-y-1.5">
                <Label htmlFor="new-thread-teacher" className="text-[13px] font-semibold">
                  Assigned teacher
                </Label>
                <Select value={newTeacherId} onValueChange={setNewTeacherId}>
                  <SelectTrigger id="new-thread-teacher">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="office">School Office (General)</SelectItem>
                    {teachers.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="new-thread-student-search" className="text-[13px] font-semibold">
                Student / guardian
              </Label>
              <Input
                id="new-thread-student-search"
                value={newStudentSearch}
                onChange={(e) => setNewStudentSearch(e.target.value)}
                placeholder="Filter students by name, roll, or phone"
              />
              <Select value={newStudentId} onValueChange={setNewStudentId}>
                <SelectTrigger>
                  <SelectValue
                    placeholder={loadingStudents ? "Loading students..." : "Choose a student"}
                  />
                </SelectTrigger>
                <SelectContent>
                  {filteredStudents.slice(0, 100).map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                      {s.class_name ? ` â€” ${s.class_name}` : ""}
                      {s.roll ? ` (Roll ${s.roll})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="new-thread-subject" className="text-[13px] font-semibold">
                Subject
              </Label>
              <Input
                id="new-thread-subject"
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                placeholder="e.g. Monthly attendance follow-up"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="new-thread-body" className="text-[13px] font-semibold">
                Message
              </Label>
              <Textarea
                id="new-thread-body"
                rows={4}
                value={newBody}
                onChange={(e) => setNewBody(e.target.value)}
                placeholder="Write your message to the guardian..."
              />
            </div>

            <label className="inline-flex items-center gap-2 text-[13px] text-text-secondary cursor-pointer select-none">
              <Checkbox
                checked={newAlsoSms}
                onCheckedChange={(v) => setNewAlsoSms(v === true)}
              />
              <span>Also send an SMS copy to the guardian&apos;s phone</span>
            </label>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={creatingThread}
              onClick={() => setNewOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={creatingThread || !newStudentId || !newSubject.trim() || !newBody.trim()}
              onClick={() => void handleCreateThread()}
              className="gap-1.5"
            >
              {creatingThread ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Send className="size-4" />
              )}
              Start conversation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
