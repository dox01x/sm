"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  buildSimSmsUri,
  buildWhatsAppUrl,
  type TeacherNotifyChannel,
} from "@/lib/teacher-notify";
import {
  Check,
  Copy,
  Loader2,
  MessageCircle,
  Send,
  Smartphone,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { cn, compareEnglishNames } from "@/lib/utils";

export interface TeacherNotifyRecipient {
  id: string;
  teacherId: string;
  teacherName: string;
  phone: string;
  subtitle?: string;
  message: string;
}

interface TeacherNotifyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  recipients: TeacherNotifyRecipient[];
  onSendBulkGateway?: () => Promise<void> | void;
  bulkGatewaySending?: boolean;
}

export function TeacherNotifyDialog({
  open,
  onOpenChange,
  title = "Notify Teachers",
  description = "Choose whether to notify teachers via Mobile SIM SMS or WhatsApp.",
  recipients,
  onSendBulkGateway,
  bulkGatewaySending = false,
}: TeacherNotifyDialogProps) {
  const [channel, setChannel] = useState<TeacherNotifyChannel>("sim_sms");
  const [sentIds, setSentIds] = useState<Set<string>>(() => new Set());
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const sortedRecipients = useMemo(
    () =>
      [...recipients].sort((a, b) =>
        compareEnglishNames(a.teacherName, b.teacherName)
      ),
    [recipients]
  );

  useEffect(() => {
    if (!open) {
      setSentIds(new Set());
      setCopiedId(null);
    }
  }, [open, recipients]);

  const markAsSent = (id: string) => {
    setSentIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const handleCopyMessage = async (id: string, message: string) => {
    try {
      await navigator.clipboard.writeText(message);
      setCopiedId(id);
      toast.success("Notification message copied");
      setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
      }, 1800);
    } catch {
      toast.error("Failed to copy message");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl w-full p-0 gap-0 overflow-hidden border-border">
        <div className="flex flex-col max-h-[88vh]">
          <DialogHeader className="p-5 pr-12 bg-surface-sunken border-b border-border">
            <DialogTitle className="text-base font-semibold">{title}</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {description}
            </DialogDescription>
          </DialogHeader>

          <div className="p-5 space-y-4 overflow-y-auto flex-1">
            {/* Delivery Channel Choice */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-foreground">
                Delivery Channel
              </p>
              <div
                role="radiogroup"
                aria-label="Notification delivery channel"
                className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={channel === "sim_sms"}
                  onClick={() => setChannel("sim_sms")}
                  className={cn(
                    "flex items-start gap-3 p-3 rounded-xl border text-left transition-colors cursor-pointer",
                    channel === "sim_sms"
                      ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                      : "border-border bg-card hover:bg-surface-hover"
                  )}
                >
                  <div
                    className={cn(
                      "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                      channel === "sim_sms"
                        ? "bg-primary text-primary-foreground"
                        : "bg-surface-sunken text-muted-foreground"
                    )}
                  >
                    <Smartphone className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-foreground">
                      Mobile SIM SMS
                    </div>
                    <p className="text-[13px] text-muted-foreground mt-0.5">
                      Open your device&apos;s SMS app with SIM to send directly.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={channel === "whatsapp"}
                  onClick={() => setChannel("whatsapp")}
                  className={cn(
                    "flex items-start gap-3 p-3 rounded-xl border text-left transition-colors cursor-pointer",
                    channel === "whatsapp"
                      ?"border-[var(--success-border)] bg-[var(--success-bg)] ring-1 ring-[var(--success-border)]"
                      : "border-border bg-card hover:bg-surface-hover"
                  )}
                >
                  <div
                    className={cn(
                      "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                      channel === "whatsapp"
                        ?"bg-[var(--success)] text-primary-foreground"
                        : "bg-surface-sunken text-muted-foreground"
                    )}
                  >
                    <MessageCircle className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-foreground">
                      WhatsApp
                    </div>
                    <p className="text-[13px] text-muted-foreground mt-0.5">
                      Open WhatsApp chat with pre-filled duty message.
                    </p>
                  </div>
                </button>
              </div>
            </div>

            {/* Recipient List */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-foreground">
                  Recipients ({sortedRecipients.length})
                </p>
                <span className="text-[13px] text-muted-foreground">
                  {sentIds.size} of {sortedRecipients.length} opened
                </span>
              </div>

              {sortedRecipients.length === 0 ? (
                <div className="text-center py-8 text-[13.5px] text-muted-foreground border border-border rounded-xl bg-card shadow-[var(--shadow-card)]">
                  No teachers selected to notify.
                </div>
              ) : (
                <div className="space-y-3">
                  {sortedRecipients.map((recipient) => {
                    const smsUri = buildSimSmsUri(recipient.phone, recipient.message);
                    const waUrl = buildWhatsAppUrl(recipient.phone, recipient.message);
                    const actionUrl = channel === "sim_sms" ? smsUri : waUrl;
                    const hasValidPhone = Boolean(actionUrl);
                    const isSent = sentIds.has(recipient.id);
                    const isCopied = copiedId === recipient.id;

                    return (
                      <div
                        key={recipient.id}
                        className="rounded-xl border border-border bg-card p-3.5 space-y-2.5"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-semibold text-foreground">
                                {recipient.teacherName}
                              </span>
                              {recipient.subtitle && (
                                <Badge variant="secondary" className="text-[13px] font-medium">
                                  {recipient.subtitle}
                                </Badge>
                              )}
                              {isSent && (
                                <Badge
                                  variant="outline"
                                  className="text-[13px] border-[var(--success-border)] text-[var(--success-text)] bg-[var(--success-bg)]"
                                >
                                  Opened
                                </Badge>
                              )}
                            </div>
                            <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                              {recipient.phone ? (
                                <span className="font-mono">{recipient.phone}</span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-destructive font-medium">
                                  <AlertCircle className="h-3.5 w-3.5" />
                                  No phone number available
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                void handleCopyMessage(recipient.id, recipient.message)
                              }
                              className="h-8 px-2.5 gap-1.5"
                            >
                              {isCopied ? (
                                <Check className="h-3.5 w-3.5 text-[var(--success-text)]" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                              {isCopied ? "Copied" : "Copy"}
                            </Button>

                            {hasValidPhone ? (
                              <Button
                                asChild
                                size="sm"
                                className={cn(
                                  "gap-1.5",
                                  channel === "whatsapp" &&
                                    "bg-[var(--success)] hover:bg-[var(--success-hover)] text-primary-foreground"
                                )}
                              >
                                <a
                                  href={actionUrl}
                                  target={channel === "whatsapp" ? "_blank" : undefined}
                                  rel={
                                    channel === "whatsapp"
                                      ? "noopener noreferrer"
                                      : undefined
                                  }
                                  onClick={() => markAsSent(recipient.id)}
                                >
                                  {channel === "sim_sms" ? (
                                    <Smartphone className="h-3.5 w-3.5" />
                                  ) : (
                                    <MessageCircle className="h-3.5 w-3.5" />
                                  )}
                                  {channel === "sim_sms"
                                    ? "Send via SIM SMS"
                                    : "Send via WhatsApp"}
                                </a>
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                disabled
                                className="h-8 px-3 gap-1.5"
                              >
                                {channel === "sim_sms" ? (
                                  <Smartphone className="h-3.5 w-3.5" />
                                ) : (
                                  <MessageCircle className="h-3.5 w-3.5" />
                                )}
                                {channel === "sim_sms"
                                  ? "Send via SIM SMS"
                                  : "Send via WhatsApp"}
                              </Button>
                            )}
                          </div>
                        </div>

                        <pre className="whitespace-pre-wrap break-words rounded-lg bg-surface-sunken p-2.5 text-[13px] leading-relaxed text-foreground/90 font-sans">
                          {recipient.message}
                        </pre>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="p-4 px-5 bg-surface-sunken border-t border-border flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="text-xs text-muted-foreground">
              {sentIds.size} of {sortedRecipients.length} teacher(s) notified
            </div>
            <div className="flex items-center gap-2 justify-end flex-wrap">
              {onSendBulkGateway && sortedRecipients.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={bulkGatewaySending}
                  onClick={() => void onSendBulkGateway()}
                  className="px-3 gap-1.5"
                >
                  {bulkGatewaySending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  Send All via SMS Gateway
                </Button>
              )}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => onOpenChange(false)}
                className="px-4"
              >
                Close
              </Button>
            </div>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
