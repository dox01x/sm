"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, MessageSquare, Plus, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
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
import { EmptyState } from "@/components/ui/empty-state";
import { SURFACE_CARD } from "@/components/ui/surface";
import { cn } from "@/lib/utils";

interface PortalThread {
  id: string;
  subject: string;
  status: string;
  last_message_at: string;
  teacher: { id: string; name: string; designation?: string | null } | null;
  message_count: number;
  last_preview: string;
  last_sender_type: string | null;
}

interface PortalMessage {
  id: string;
  sender_type: string;
  sender_name: string;
  body: string;
  created_at: string;
}

interface PortalTeacherOption {
  id: string;
  name: string;
  designation?: string | null;
}

export function PortalMessagesTab() {
  const [threads, setThreads] = useState<PortalThread[]>([]);
  const [teachers, setTeachers] = useState<PortalTeacherOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeThread, setActiveThread] = useState<PortalThread | null>(null);
  const [messages, setMessages] = useState<PortalMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);

  const [replyText, setReplyText] = useState("");
  const [sendingReply, setSendingReply] = useState(false);

  const [newOpen, setNewOpen] = useState(false);
  const [newTeacherId, setNewTeacherId] = useState("office");
  const [newSubject, setNewSubject] = useState("");
  const [newBody, setNewBody] = useState("");
  const [creating, setCreating] = useState(false);

  const loadThreads = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/portal/messages", { cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        threads?: PortalThread[];
        teachers?: PortalTeacherOption[];
        error?: string;
      };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load messages");
      }
      setThreads(json.threads || []);
      setTeachers(json.teachers || []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load messages");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  const selectThread = async (t: PortalThread) => {
    setActiveThread(t);
    setLoadingMsgs(true);
    try {
      const res = await fetch(
        `/api/portal/messages?thread_id=${encodeURIComponent(t.id)}`,
        { cache: "no-store" }
      );
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        messages?: PortalMessage[];
        error?: string;
      };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load conversation");
      }
      setMessages(json.messages || []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load conversation");
    } finally {
      setLoadingMsgs(false);
    }
  };

  const handleStartThread = async () => {
    if (newSubject.trim().length < 2 || !newBody.trim()) {
      toast.error("Please enter a subject and message");
      return;
    }
    setCreating(true);
    try {
      const res = await fetch("/api/portal/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_thread",
          teacher_id: newTeacherId === "office" ? null : newTeacherId,
          subject: newSubject.trim(),
          body: newBody.trim(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        thread?: PortalThread;
        message?: PortalMessage;
        error?: string;
      };
      if (!res.ok || !json.success || !json.thread) {
        throw new Error(json.error || "Failed to send message");
      }
      setThreads((prev) => [json.thread!, ...prev]);
      setActiveThread(json.thread);
      setMessages(json.message ? [json.message] : []);
      setNewOpen(false);
      setNewSubject("");
      setNewBody("");
      setNewTeacherId("office");
      toast.success("Message sent to school");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send message");
    } finally {
      setCreating(false);
    }
  };

  const handleReply = async () => {
    if (!activeThread || !replyText.trim()) return;
    setSendingReply(true);
    try {
      const res = await fetch("/api/portal/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reply",
          thread_id: activeThread.id,
          body: replyText.trim(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        message?: PortalMessage;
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
                last_sender_type: "guardian",
              }
            : x
        )
      );
      setReplyText("");
      toast.success("Reply sent");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send reply");
    } finally {
      setSendingReply(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className={cn(SURFACE_CARD, "p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3")}>
        <div>
          <h2 className="text-base font-semibold text-foreground">School &amp; teacher messages</h2>
          <p className="text-[13px] text-text-secondary mt-0.5">
            Contact teachers or the school office and read replies here.
          </p>
        </div>
        <Button type="button" size="sm" onClick={() => setNewOpen(true)} className="gap-1.5 h-10 sm:h-9">
          <Plus className="size-4" />
          New message
        </Button>
      </div>

      {!loading && threads.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title="No messages yet"
          description="Send a message to your child's teacher or the school office to start a conversation."
          action={{
            label: "Message teacher or office",
            icon: Plus,
            onClick: () => setNewOpen(true),
          }}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] gap-5 items-start">
          <div className={cn(SURFACE_CARD, "divide-y divide-border overflow-hidden max-h-[520px] overflow-y-auto")}>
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
                    {t.last_sender_type && t.last_sender_type !== "guardian" && (
                      <Badge variant="outline" className="shrink-0 text-[13px]">
                        Replied
                      </Badge>
                    )}
                  </div>
                  <p className="text-[12.5px] text-text-secondary mt-1 truncate">
                    {t.teacher?.name || "School Office"}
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

          <div className={cn(SURFACE_CARD, "flex flex-col min-h-[420px] overflow-hidden")}>
            {!activeThread ? (
              <div className="flex-1 flex items-center justify-center p-8 text-sm text-text-muted">
                Select a conversation to read messages and reply.
              </div>
            ) : (
              <>
                <div className="p-4 border-b border-border">
                  <h3 className="text-base font-semibold text-foreground">{activeThread.subject}</h3>
                  <p className="text-[13px] text-text-secondary">
                    {activeThread.teacher?.name || "School Office"}
                  </p>
                </div>

                <div className="flex-1 p-4 space-y-3 overflow-y-auto max-h-[380px]">
                  {loadingMsgs ? (
                    <div className="py-10 text-center text-sm text-text-muted">Loading...</div>
                  ) : (
                    messages.map((m) => {
                      const isGuardian = m.sender_type === "guardian" || m.sender_type === "student";
                      return (
                        <div
                          key={m.id}
                          className={cn("flex flex-col", isGuardian ? "items-end" : "items-start")}
                        >
                          <span className="text-[13px] text-text-muted mb-1 tabular-nums">
                            {m.sender_name} · {new Date(m.created_at).toLocaleString("en-GB")}
                          </span>
                          <div
                            className={cn(
                              "max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed border border-border whitespace-pre-wrap break-words",
                              isGuardian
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

                <div className="p-4 border-t border-border flex items-end gap-2">
                  <Textarea
                    id="portal-msg-reply"
                    name="reply"
                    aria-label="Write a reply"
                    rows={2}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Write a reply..."
                  />
                  <Button
                    type="button"
                    disabled={sendingReply || !replyText.trim()}
                    onClick={() => void handleReply()}
                    className="gap-1.5 shrink-0 h-10"
                  >
                    {sendingReply ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                    Send
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Message teacher or school office</DialogTitle>
            <DialogDescription>
              Your message will appear in the school Messages inbox and replies will show here.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="portal-msg-recipient" className="text-[13px] font-semibold">
                Recipient
              </Label>
              <Select value={newTeacherId} onValueChange={setNewTeacherId}>
                <SelectTrigger id="portal-msg-recipient">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="office">School Office / Administration</SelectItem>
                  {teachers.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                      {t.designation ? ` (${t.designation})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="portal-msg-subject" className="text-[13px] font-semibold">
                Subject
              </Label>
              <Input
                id="portal-msg-subject"
                name="subject"
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                placeholder="e.g. Leave request or fee inquiry"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="portal-msg-body" className="text-[13px] font-semibold">
                Message
              </Label>
              <Textarea
                id="portal-msg-body"
                name="body"
                rows={4}
                value={newBody}
                onChange={(e) => setNewBody(e.target.value)}
                placeholder="Write your message..."
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={creating}
              onClick={() => setNewOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={creating || newSubject.trim().length < 2 || !newBody.trim()}
              onClick={() => void handleStartThread()}
              className="gap-1.5"
            >
              {creating ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              Send message
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
