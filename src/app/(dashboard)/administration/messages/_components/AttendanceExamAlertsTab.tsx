"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  Award,
  Bell,
  CalendarX2,
  CheckCircle2,
  ClipboardList,
  Loader2,
  MessageCircle,
  Send,
  Smartphone,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { TableSkeleton } from "@/components/feedback/table-skeleton";
import { SURFACE_CARD } from "@/components/ui/surface";
import {
  TeacherNotifyDialog,
  type TeacherNotifyRecipient,
} from "@/components/common/teacher-notify-dialog";
import {
  buildExamDutyMessage,
  buildSimSmsUri,
  buildWhatsAppUrl,
} from "@/lib/teacher-notify";
import { cn } from "@/lib/utils";

export type AlertSectionId = "absences" | "low_attendance" | "exam_duties" | "results";

interface AbsentItem {
  student_id: string;
  student_name: string;
  roll: string | null;
  class_id: string;
  class_name: string;
  phone: string | null;
  already_sent_today: boolean;
}

interface LowAttItem {
  student_id: string;
  student_name: string;
  roll: string | null;
  class_id: string;
  class_name: string;
  phone: string | null;
  attended: number;
  total: number;
  rate: number;
  already_sent_today: boolean;
}

interface ExamDutyItem {
  id: string;
  exam_id: string | null;
  exam_name: string;
  exam_date: string;
  start_time: string;
  end_time: string;
  room_name: string;
  teacher_id: string;
  teacher_name: string;
  teacher_phone: string;
}

interface PublishedExamItem {
  id: string;
  name: string;
  term: number | null;
  is_published: boolean;
  result_count: number;
}

interface AttendanceExamAlertsTabProps {
  classes: Array<{ id: string; name: string }>;
  schoolName: string;
  canSeeAttendance: boolean;
  canSeeExams: boolean;
  initialSection?: AlertSectionId;
  initialClassId?: string;
  initialExamId?: string;
  onDispatched?: () => void;
}

export function AttendanceExamAlertsTab({
  classes,
  schoolName,
  canSeeAttendance,
  canSeeExams,
  initialSection,
  initialClassId = "all",
  initialExamId = "all",
  onDispatched,
}: AttendanceExamAlertsTabProps) {
  const availableSections = useMemo(() => {
    const list: Array<{ value: AlertSectionId; label: string }> = [];
    if (canSeeAttendance) {
      list.push({ value: "absences", label: "Today's absences" });
      list.push({ value: "low_attendance", label: "Low attendance (<75%)" });
    }
    if (canSeeExams) {
      list.push({ value: "exam_duties", label: "Exam duties" });
      list.push({ value: "results", label: "Published results" });
    }
    return list;
  }, [canSeeAttendance, canSeeExams]);

  const defaultSection: AlertSectionId =
    initialSection && availableSections.some((s) => s.value === initialSection)
      ? initialSection
      : availableSections[0]?.value || "absences";

  const [section, setSection] = useState<AlertSectionId>(defaultSection);
  const [classFilter, setClassFilter] = useState(initialClassId || "all");
  const [examFilter, setExamFilter] = useState(initialExamId || "all");

  useEffect(() => {
    if (initialSection && availableSections.some((s) => s.value === initialSection)) {
      setSection(initialSection);
    }
  }, [initialSection, availableSections]);

  useEffect(() => {
    setClassFilter(initialClassId || "all");
  }, [initialClassId]);

  useEffect(() => {
    setExamFilter(initialExamId || "all");
  }, [initialExamId]);

  const [loading, setLoading] = useState(true);
  const [todayDate, setTodayDate] = useState("");
  const [absences, setAbsences] = useState<AbsentItem[]>([]);
  const [lowAtt, setLowAtt] = useState<LowAttItem[]>([]);
  const [examDuties, setExamDuties] = useState<ExamDutyItem[]>([]);
  const [publishedExams, setPublishedExams] = useState<PublishedExamItem[]>([]);

  const [selectedAbsentIds, setSelectedAbsentIds] = useState<string[]>([]);
  const [sendingAbsences, setSendingAbsences] = useState(false);
  const [sendingLowAtt, setSendingLowAtt] = useState(false);
  const [sendingDutyGateway, setSendingDutyGateway] = useState(false);
  const [notifyDialogOpen, setNotifyDialogOpen] = useState(false);
  const [notifyRecipients, setNotifyRecipients] = useState<TeacherNotifyRecipient[]>([]);
  const [activeDutyBatch, setActiveDutyBatch] = useState<ExamDutyItem[]>([]);
  const [resultConfirmExam, setResultConfirmExam] = useState<PublishedExamItem | null>(null);
  const [sendingResultSms, setSendingResultSms] = useState(false);

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (classFilter !== "all") qs.set("class_id", classFilter);
      if (examFilter !== "all") qs.set("exam_id", examFilter);
      const res = await fetch(`/api/administration/messages/alerts-data?${qs.toString()}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        todayDate?: string;
        todayAbsences?: AbsentItem[];
        lowAttendance?: LowAttItem[];
        examDuties?: ExamDutyItem[];
        publishedExams?: PublishedExamItem[];
        error?: string;
      };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load alert queues");
      }
      setTodayDate(json.todayDate || "");
      setAbsences(json.todayAbsences || []);
      setLowAtt(json.lowAttendance || []);
      setExamDuties(json.examDuties || []);
      setPublishedExams(json.publishedExams || []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load alerts");
    } finally {
      setLoading(false);
    }
  }, [classFilter, examFilter]);

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts]);

  const unsentAbsences = useMemo(
    () => absences.filter((a) => !a.already_sent_today && (a.phone || "").trim().length >= 8),
    [absences]
  );

  const handleSendAbsenceSms = async (ids?: string[]) => {
    const targets =
      ids && ids.length > 0
        ? ids
        : selectedAbsentIds.length > 0
          ? selectedAbsentIds
          : unsentAbsences.map((a) => a.student_id);
    if (targets.length === 0) {
      toast.info("No pending absent students with phone numbers to notify");
      return;
    }
    setSendingAbsences(true);
    try {
      const res = await fetch("/api/administration/messages/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audience: "absence_today",
          student_ids: targets,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to send absence SMS");
      }
      toast.success(json.message || "Absence alerts sent");
      setSelectedAbsentIds([]);
      await loadAlerts();
      onDispatched?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send absence SMS");
    } finally {
      setSendingAbsences(false);
    }
  };

  const handleSendLowAttendance = async (items: LowAttItem[]) => {
    const eligible = items.filter((i) => !i.already_sent_today && (i.phone || "").trim().length >= 8);
    if (eligible.length === 0) {
      toast.info("All eligible low-attendance guardians were already notified today");
      return;
    }
    setSendingLowAtt(true);
    try {
      const monthLabel = new Date().toLocaleDateString("en-GB", {
        month: "long",
        year: "numeric",
        timeZone: "Asia/Dhaka",
      });
      const classLabel =
        classFilter !== "all"
          ? classes.find((c) => c.id === classFilter)?.name || eligible[0].class_name
          : eligible[0].class_name;
      const res = await fetch("/api/attendance/low-attendance/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          className: classLabel,
          monthLabel,
          students: eligible.slice(0, 250).map((s) => ({
            studentId: s.student_id,
            rate: s.rate,
          })),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        sentCount?: number;
        skippedCount?: number;
        error?: string;
      };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to send low-attendance alerts");
      }
      toast.success(
        `Sent low-attendance SMS to ${json.sentCount ?? 0} guardian(s)` +
          (json.skippedCount ? ` (${json.skippedCount} skipped)` : "")
      );
      await loadAlerts();
      onDispatched?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send low-attendance alerts");
    } finally {
      setSendingLowAtt(false);
    }
  };

  const openDutyNotifyDialog = (items: ExamDutyItem[]) => {
    const recipients: TeacherNotifyRecipient[] = items.map((d) => ({
      id: d.id,
      teacherId: d.teacher_id,
      teacherName: d.teacher_name,
      phone: d.teacher_phone,
      subtitle: `${d.room_name} Â· ${d.exam_date}`,
      message: buildExamDutyMessage({
        schoolName,
        teacherName: d.teacher_name,
        examName: d.exam_name,
        examDate: d.exam_date,
        startTime: d.start_time,
        endTime: d.end_time,
        roomName: d.room_name,
      }),
    }));
    setActiveDutyBatch(items);
    setNotifyRecipients(recipients);
    setNotifyDialogOpen(true);
  };

  const handleBulkDutyGateway = async () => {
    if (activeDutyBatch.length === 0) return;
    const validDuties = activeDutyBatch.filter((d) => Boolean(d.exam_id));
    if (validDuties.length === 0) {
      toast.error("Exam reference is missing for these duties");
      return;
    }

    // Group duties by (exam_id, exam_date, start_time, end_time) so each shift receives accurate date & timing
    const groups = new Map<string, ExamDutyItem[]>();
    for (const d of validDuties) {
      const key = `${d.exam_id}::${d.exam_date}::${d.start_time}::${d.end_time}`;
      const list = groups.get(key) || [];
      list.push(d);
      groups.set(key, list);
    }

    setSendingDutyGateway(true);
    try {
      let totalSent = 0;
      let totalSkipped = 0;
      let failedGroups = 0;

      for (const batch of groups.values()) {
        const first = batch[0];
        const res = await fetch("/api/exams/duties/notify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            examId: first.exam_id,
            examName: first.exam_name,
            examDate: first.exam_date,
            startTime: first.start_time,
            endTime: first.end_time,
            assignments: batch.map((d) => ({
              teacherId: d.teacher_id,
              roomName: d.room_name,
            })),
          }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          success?: boolean;
          sentCount?: number;
          skippedCount?: number;
          error?: string;
        };
        if (!res.ok || !json.success) {
          failedGroups += 1;
          continue;
        }
        totalSent += Number(json.sentCount ?? 0);
        totalSkipped += Number(json.skippedCount ?? 0);
      }

      if (failedGroups === groups.size) {
        throw new Error("Failed to send exam duty SMS");
      }
      toast.success(
        `Sent duty SMS to ${totalSent} teacher(s)` +
          (totalSkipped ? ` (${totalSkipped} skipped)` : "") +
          (failedGroups > 0 ? ` Â· ${failedGroups} shift group(s) failed` : "")
      );
      onDispatched?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send exam duty SMS");
    } finally {
      setSendingDutyGateway(false);
    }
  };

  const handleSendResultSms = async (exam: PublishedExamItem) => {
    setSendingResultSms(true);
    try {
      const res = await fetch("/api/results/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exam_id: exam.id,
          is_published: true,
          autoPostNotice: false,
          sendResultSms: true,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        error?: string;
      };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to queue result SMS");
      }
      toast.success(`Result SMS queued for ${exam.name} guardians (duplicate alerts skipped automatically)`);
      setResultConfirmExam(null);
      onDispatched?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send result SMS");
    } finally {
      setSendingResultSms(false);
    }
  };

  const distinctExams = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of examDuties) {
      if (d.exam_id) map.set(d.exam_id, d.exam_name);
    }
    return Array.from(map.entries());
  }, [examDuties]);

  return (
    <div className="space-y-4">
      {/* Sub-section Switcher + Filter */}
      <div className={cn(SURFACE_CARD, "p-4 flex flex-col md:flex-row md:items-center justify-between gap-3")}>
        <div className="overflow-x-auto no-scrollbar">
          <SegmentedControl<AlertSectionId>
            ariaLabel="Operational alert category"
            size="sm"
            options={availableSections}
            value={section}
            onValueChange={setSection}
          />
        </div>

        {(section === "absences" || section === "low_attendance") && (
          <div className="w-full md:w-52">
            <Select value={classFilter} onValueChange={setClassFilter}>
              <SelectTrigger>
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
        )}

        {section === "exam_duties" && distinctExams.length > 0 && (
          <div className="w-full md:w-60">
            <Select value={examFilter} onValueChange={setExamFilter}>
              <SelectTrigger>
                <SelectValue placeholder="All exams" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All upcoming exams</SelectItem>
                {distinctExams.map(([id, name]) => (
                  <SelectItem key={id} value={id}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      {/* Section 1: Today's Absences */}
      {section === "absences" && (
        <div className={cn(SURFACE_CARD, "overflow-hidden")}>
          <div className="p-4 sm:px-5 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                Today&apos;s absent students ({todayDate || "Today"})
              </h3>
              <p className="text-[13px] text-text-secondary mt-0.5 tabular-nums">
                {absences.length} marked absent Â· {unsentAbsences.length} pending notification
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={sendingAbsences || (selectedAbsentIds.length === 0 && unsentAbsences.length === 0)}
              onClick={() => void handleSendAbsenceSms()}
              className="gap-1.5"
            >
              {sendingAbsences ? <Loader2 className="size-4 animate-spin" /> : <Bell className="size-4" />}
              {selectedAbsentIds.length > 0
                ? `Send absence SMS (${selectedAbsentIds.length})`
                : `Notify all pending (${unsentAbsences.length})`}
            </Button>
          </div>

          {loading ? (
            <div className="p-4">
              <TableSkeleton rows={4} columns={5} className="border-0 shadow-none" />
            </div>
          ) : absences.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title="No absences recorded today"
              description="Students marked absent in Daily Attendance will appear here for guardian notification."
              className="border-0 shadow-none"
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-surface-sunken/85 border-border hover:bg-surface-sunken/85">
                  <TableHead className="w-11 text-center">
                    <Checkbox
                      aria-label="Select all absent students"
                      checked={
                        unsentAbsences.length > 0 &&
                        selectedAbsentIds.length === unsentAbsences.length
                      }
                      onCheckedChange={() => {
                        if (selectedAbsentIds.length === unsentAbsences.length) {
                          setSelectedAbsentIds([]);
                        } else {
                          setSelectedAbsentIds(unsentAbsences.map((a) => a.student_id));
                        }
                      }}
                    />
                  </TableHead>
                  <TableHead>Student</TableHead>
                  <TableHead>Class</TableHead>
                  <TableHead>Guardian phone</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Send via</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {absences.map((item) => {
                  const phone = (item.phone || "").trim();
                  const msg = `${schoolName}: Dear Guardian, ${item.student_name} was marked ABSENT today, ${todayDate}. Please contact the school office if needed.`;
                  const waUrl = buildWhatsAppUrl(phone, msg);
                  const smsUri = buildSimSmsUri(phone, msg);

                  return (
                    <TableRow key={item.student_id} className="border-border">
                      <TableCell className="text-center">
                        <Checkbox
                          aria-label={`Select ${item.student_name}`}
                          disabled={item.already_sent_today || !phone}
                          checked={selectedAbsentIds.includes(item.student_id)}
                          onCheckedChange={() =>
                            setSelectedAbsentIds((prev) =>
                              prev.includes(item.student_id)
                                ? prev.filter((id) => id !== item.student_id)
                                : [...prev, item.student_id]
                            )
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <p className="text-sm font-semibold text-foreground">{item.student_name}</p>
                        <p className="text-[13px] text-text-muted tabular-nums">Roll {item.roll || "N/A"}</p>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{item.class_name}</Badge>
                      </TableCell>
                      <TableCell className="font-mono text-[13px] tabular-nums text-text-secondary">
                        {phone || <span className="font-sans text-destructive">Missing phone</span>}
                      </TableCell>
                      <TableCell>
                        {item.already_sent_today ? (
                          <Badge variant="outline" className="bg-[var(--success-bg)] text-[var(--success-text)] border-[var(--success-border)]">
                            Notified today
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="bg-[var(--warning-bg)] text-[var(--warning-text)] border-[var(--warning-border)]">
                            Pending
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={item.already_sent_today || !phone || sendingAbsences}
                            onClick={() => void handleSendAbsenceSms([item.student_id])}
                            className="h-8 px-2.5 gap-1 text-[12.5px]"
                          >
                            <CalendarX2 className="size-3.5" />
                            SMS
                          </Button>
                          {waUrl && (
                            <Button asChild size="sm" variant="outline" className="h-8 px-2" title="WhatsApp">
                              <a href={waUrl} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${item.student_name}`}>
                                <MessageCircle className="size-3.5" />
                              </a>
                            </Button>
                          )}
                          {smsUri && (
                            <Button asChild size="sm" variant="outline" className="h-8 px-2" title="Mobile SIM SMS">
                              <a href={smsUri} aria-label={`SIM SMS ${item.student_name}`}>
                                <Smartphone className="size-3.5" />
                              </a>
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </div>
      )}

      {/* Section 2: Low Attendance (<75%) */}
      {section === "low_attendance" && (
        <div className={cn(SURFACE_CARD, "overflow-hidden")}>
          <div className="p-4 sm:px-5 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                Students below 75% attendance (last 30 days)
              </h3>
              <p className="text-[13px] text-text-secondary mt-0.5 tabular-nums">
                {lowAtt.length} {lowAtt.length === 1 ? "student" : "students"} requiring guardian follow-up
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={sendingLowAtt || lowAtt.length === 0}
              onClick={() => void handleSendLowAttendance(lowAtt)}
              className="gap-1.5"
            >
              {sendingLowAtt ? <Loader2 className="size-4 animate-spin" /> : <AlertTriangle className="size-4" />}
              Notify guardians ({lowAtt.filter((i) => !i.already_sent_today && i.phone).length})
            </Button>
          </div>

          {loading ? (
            <div className="p-4">
              <TableSkeleton rows={4} columns={5} className="border-0 shadow-none" />
            </div>
          ) : lowAtt.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title="All students meet attendance threshold"
              description="No students with at least 3 marked days fell below 75% attendance over the past 30 days."
              className="border-0 shadow-none"
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-surface-sunken/85 border-border hover:bg-surface-sunken/85">
                  <TableHead>Student</TableHead>
                  <TableHead>Class</TableHead>
                  <TableHead>Guardian phone</TableHead>
                  <TableHead className="text-right">30-day rate</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Quick send</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lowAtt.map((item) => {
                  const phone = (item.phone || "").trim();
                  const msg = `${schoolName}: Attendance Alert for ${item.student_name} (${item.class_name}). Attendance over the past 30 days is ${item.rate}% (below 75%). Please ensure regular attendance.`;
                  const waUrl = buildWhatsAppUrl(phone, msg);
                  const smsUri = buildSimSmsUri(phone, msg);

                  return (
                    <TableRow key={item.student_id} className="border-border">
                      <TableCell>
                        <p className="text-sm font-semibold text-foreground">{item.student_name}</p>
                        <p className="text-[13px] text-text-muted tabular-nums">Roll {item.roll || "N/A"}</p>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{item.class_name}</Badge>
                      </TableCell>
                      <TableCell className="font-mono text-[13px] tabular-nums text-text-secondary">
                        {phone || <span className="font-sans text-destructive">Missing phone</span>}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <Badge variant="outline" className="bg-[var(--danger-bg)] text-[var(--danger-text)] border-[var(--danger-border)]">
                          {item.rate}% ({item.attended}/{item.total})
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {item.already_sent_today ? (
                          <Badge variant="outline" className="bg-[var(--success-bg)] text-[var(--success-text)] border-[var(--success-border)]">
                            Notified today
                          </Badge>
                        ) : (
                          <span className="text-[13px] text-text-muted">Not sent today</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={item.already_sent_today || !phone || sendingLowAtt}
                            onClick={() => void handleSendLowAttendance([item])}
                            className="h-8 px-2.5 text-[12.5px]"
                          >
                            SMS
                          </Button>
                          {waUrl && (
                            <Button asChild size="sm" variant="outline" className="h-8 px-2" title="WhatsApp">
                              <a href={waUrl} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${item.student_name}`}>
                                <MessageCircle className="size-3.5" />
                              </a>
                            </Button>
                          )}
                          {smsUri && (
                            <Button asChild size="sm" variant="outline" className="h-8 px-2" title="Mobile SIM SMS">
                              <a href={smsUri} aria-label={`SIM SMS ${item.student_name}`}>
                                <Smartphone className="size-3.5" />
                              </a>
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </div>
      )}

      {/* Section 3: Exam Duties */}
      {section === "exam_duties" && (
        <div className={cn(SURFACE_CARD, "overflow-hidden")}>
          <div className="p-4 sm:px-5 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                Upcoming exam invigilation duties
              </h3>
              <p className="text-[13px] text-text-secondary mt-0.5 tabular-nums">
                {examDuties.length} scheduled{" "}
                {examDuties.length === 1 ? "assignment" : "assignments"} from {todayDate || "today"} onward
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={examDuties.length === 0}
              onClick={() => openDutyNotifyDialog(examDuties)}
              className="gap-1.5"
            >
              <Send className="size-4" />
              Notify assigned teachers ({examDuties.length})
            </Button>
          </div>

          {loading ? (
            <div className="p-4">
              <TableSkeleton rows={4} columns={5} className="border-0 shadow-none" />
            </div>
          ) : examDuties.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="No upcoming exam duties scheduled"
              description="Invigilation assignments created in Examinations will appear here for SMS and WhatsApp dispatch."
              className="border-0 shadow-none"
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-surface-sunken/85 border-border hover:bg-surface-sunken/85">
                  <TableHead>Teacher</TableHead>
                  <TableHead>Exam</TableHead>
                  <TableHead>Date &amp; time</TableHead>
                  <TableHead>Hall</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {examDuties.map((duty) => (
                  <TableRow key={duty.id} className="border-border">
                    <TableCell>
                      <p className="text-sm font-semibold text-foreground">{duty.teacher_name}</p>
                      <p className="text-[13px] font-mono text-text-muted tabular-nums">
                        {duty.teacher_phone || "Missing phone"}
                      </p>
                    </TableCell>
                    <TableCell className="text-sm text-foreground">{duty.exam_name}</TableCell>
                    <TableCell className="text-[13px] tabular-nums text-text-secondary">
                      {duty.exam_date} Â· {duty.start_time}â€“{duty.end_time}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{duty.room_name}</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => openDutyNotifyDialog([duty])}
                        className="h-8 px-2.5 gap-1.5 text-[12.5px]"
                      >
                        <Send className="size-3.5" />
                        Notify
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      )}

      {/* Section 4: Published Results SMS */}
      {section === "results" && (
        <div className={cn(SURFACE_CARD, "overflow-hidden")}>
          <div className="p-4 sm:px-5 border-b border-border">
            <h3 className="text-sm font-semibold text-foreground">
              Published examination result alerts
            </h3>
            <p className="text-[13px] text-text-secondary mt-0.5">
              Send GPA and grade notifications to guardians. Students already notified with the same grade are skipped automatically.
            </p>
          </div>

          {loading ? (
            <div className="p-4">
              <TableSkeleton rows={4} columns={4} className="border-0 shadow-none" />
            </div>
          ) : publishedExams.length === 0 ? (
            <EmptyState
              icon={Award}
              title="No published examinations"
              description="Once an exam is published in Publish Results, you can send guardian result SMS alerts from here."
              className="border-0 shadow-none"
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-surface-sunken/85 border-border hover:bg-surface-sunken/85">
                  <TableHead>Examination</TableHead>
                  <TableHead>Finalized results</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {publishedExams.map((exam) => (
                  <TableRow key={exam.id} className="border-border">
                    <TableCell className="text-sm font-semibold text-foreground">
                      {exam.name}
                    </TableCell>
                    <TableCell className="text-sm tabular-nums text-text-secondary">
                      {exam.result_count} {exam.result_count === 1 ? "student" : "students"}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={exam.result_count === 0}
                        onClick={() => setResultConfirmExam(exam)}
                        className="h-8 px-3 gap-1.5"
                      >
                        <Send className="size-3.5" />
                        Send result SMS
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      )}

      <TeacherNotifyDialog
        open={notifyDialogOpen}
        onOpenChange={setNotifyDialogOpen}
        title="Notify exam invigilators"
        description="Deliver invigilation details via Mobile SIM SMS, WhatsApp, or SMS Gateway."
        recipients={notifyRecipients}
        onSendBulkGateway={handleBulkDutyGateway}
        bulkGatewaySending={sendingDutyGateway}
      />

      <ConfirmDialog
        open={Boolean(resultConfirmExam)}
        onOpenChange={(open) => {
          if (!sendingResultSms && !open) setResultConfirmExam(null);
        }}
        title={resultConfirmExam ? `Send result SMS for ${resultConfirmExam.name}` : "Send result SMS"}
        description="Guardians with finalized results will receive their student's GPA and grade via SMS. Students already sent the same result are skipped automatically."
        confirmLabel="Queue result SMS"
        loading={sendingResultSms}
        onConfirm={() => {
          if (resultConfirmExam) void handleSendResultSms(resultConfirmExam);
        }}
      />
    </div>
  );
}
