"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  History,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { KpiStrip, type KpiStripItem } from "@/components/ui/kpi-strip";
import { VercelTabs } from "@/components/ui/vercel-tabs";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { createClient } from "@/lib/supabase/client";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { useUrlTab } from "@/lib/hooks/use-url-tab";
import { formatTaka } from "@/lib/finance-utils";
import type { AlertSectionId } from "./_components/AttendanceExamAlertsTab";

const TabPanelSkeleton = () => (
  <div className="space-y-4">
    <Skeleton className="h-12 w-full rounded-xl" />
    <Skeleton className="h-64 w-full rounded-2xl" />
  </div>
);

const DueRemindersTab = dynamic(
  () => import("./_components/DueRemindersTab").then((m) => m.DueRemindersTab),
  { ssr: false, loading: TabPanelSkeleton }
);
const ComposeBroadcastTab = dynamic(
  () => import("./_components/ComposeBroadcastTab").then((m) => m.ComposeBroadcastTab),
  { ssr: false, loading: TabPanelSkeleton }
);
const AttendanceExamAlertsTab = dynamic(
  () => import("./_components/AttendanceExamAlertsTab").then((m) => m.AttendanceExamAlertsTab),
  { ssr: false, loading: TabPanelSkeleton }
);
const ConversationsTab = dynamic(
  () => import("./_components/ConversationsTab").then((m) => m.ConversationsTab),
  { ssr: false, loading: TabPanelSkeleton }
);
const DeliveryLogTab = dynamic(
  () => import("./_components/DeliveryLogTab").then((m) => m.DeliveryLogTab),
  { ssr: false, loading: TabPanelSkeleton }
);

const MESSAGE_TAB_IDS = ["dues", "compose", "alerts", "threads", "logs"] as const;
type MessageTabId = (typeof MESSAGE_TAB_IDS)[number];

interface GatewaySummary {
  provider: string;
  configured: boolean;
  mockMode: boolean;
  senderId: string;
}

interface SummaryStats {
  sentToday: number;
  sentLast30Days: number;
  openThreads: number;
  unreadThreads: number;
  unreadMessages: number;
}

function MessagesCenterContent() {
  const supabase = useMemo(() => createClient(), []);
  const { role, loading: roleLoading } = useUserRole();
  const searchParams = useSearchParams();

  const canSeeDues = role === "super_admin" || role === "admin" || role === "accountant";
  const canSeeAlerts =
    role === "super_admin" ||
    role === "admin" ||
    role === "class_teacher" ||
    role === "exam_controller";
  const canSeeAttendanceAlerts =
    role === "super_admin" || role === "admin" || role === "class_teacher";
  const canSeeExamAlerts =
    role === "super_admin" || role === "admin" || role === "exam_controller";
  const canSeeThreads =
    role === "super_admin" || role === "admin" || role === "class_teacher";
  const canMessageStaff =
    role === "super_admin" || role === "admin" || role === "exam_controller";
  const canDirectPhone =
    role === "super_admin" ||
    role === "admin" ||
    role === "accountant" ||
    role === "exam_controller";

  const visibleTabs = useMemo(() => {
    const list: Array<{
      id: MessageTabId;
      label: string;
      icon: React.ReactNode;
      badge?: number | string;
    }> = [];
    if (canSeeDues) {
      list.push({
        id: "dues",
        label: "Due reminders",
        icon: <AlertTriangle className="size-4" />,
      });
    }
    list.push({
      id: "compose",
      label: "Compose & broadcast",
      icon: <Send className="size-4" />,
    });
    if (canSeeAlerts) {
      list.push({
        id: "alerts",
        label: "Attendance & exam alerts",
        icon: <Bell className="size-4" />,
      });
    }
    if (canSeeThreads) {
      list.push({
        id: "threads",
        label: "Conversations",
        icon: <MessageSquare className="size-4" />,
      });
    }
    list.push({
      id: "logs",
      label: "Delivery log",
      icon: <History className="size-4" />,
    });
    return list;
  }, [canSeeDues, canSeeAlerts, canSeeThreads]);

  const fallbackTab: MessageTabId = visibleTabs[0]?.id || "compose";
  const [urlTab, setUrlTab] = useUrlTab<MessageTabId>(MESSAGE_TAB_IDS, fallbackTab);
  const queryTabParam = searchParams.get("tab");

  useEffect(() => {
    if (queryTabParam && (MESSAGE_TAB_IDS as readonly string[]).includes(queryTabParam)) {
      setUrlTab(queryTabParam as MessageTabId);
    } else if (!roleLoading && !queryTabParam && visibleTabs[0]) {
      setUrlTab(visibleTabs[0].id);
    }
    // Sync when role finishes loading or URL query ?tab= changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryTabParam, roleLoading, fallbackTab]);

  const activeTab: MessageTabId = visibleTabs.some((t) => t.id === urlTab)
    ? urlTab
    : fallbackTab;

  const [classes, setClasses] = useState<Array<{ id: string; name: string }>>([]);
  const [teachers, setTeachers] = useState<Array<{ id: string; name: string }>>([]);
  const [schoolName, setSchoolName] = useState("Basurhat Model Madrasah");
  const [gateway, setGateway] = useState<GatewaySummary | null>(null);
  const [stats, setStats] = useState<SummaryStats>({
    sentToday: 0,
    sentLast30Days: 0,
    openThreads: 0,
    unreadThreads: 0,
    unreadMessages: 0,
  });
  const [dueSummary, setDueSummary] = useState<{ count: number; totalOutstanding: number } | null>(
    null
  );
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [newThreadSignal, setNewThreadSignal] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const loadSummary = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/administration/messages/send", { cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        gateway?: GatewaySummary;
        schoolName?: string;
        stats?: SummaryStats;
      };
      if (res.ok && json.success) {
        if (json.gateway) setGateway(json.gateway);
        if (json.schoolName) setSchoolName(json.schoolName);
        if (json.stats) setStats(json.stats);
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      const [cRes, tRes] = await Promise.all([
        supabase.from("classes").select("id, name").order("numeric_value"),
        supabase.from("teachers").select("id, name").order("name"),
      ]);
      setClasses((cRes.data as Array<{ id: string; name: string }>) ?? []);
      setTeachers((tRes.data as Array<{ id: string; name: string }>) ?? []);
    })();
    void loadSummary();
  }, [supabase, loadSummary]);

  const handleDispatched = useCallback(() => {
    setRefreshSignal((n) => n + 1);
    void loadSummary();
  }, [loadSummary]);

  const initialAlertSection = (() => {
    const raw = searchParams.get("section");
    if (
      raw === "absences" ||
      raw === "low_attendance" ||
      raw === "exam_duties" ||
      raw === "results"
    ) {
      return raw as AlertSectionId;
    }
    return undefined;
  })();

  const tabsWithBadges = useMemo(
    () =>
      visibleTabs.map((t) => {
        if (t.id === "threads" && stats.unreadMessages > 0) {
          return { ...t, badge: stats.unreadMessages };
        }
        if (t.id === "dues" && dueSummary && dueSummary.count > 0) {
          return { ...t, badge: dueSummary.count };
        }
        return t;
      }),
    [visibleTabs, stats.unreadMessages, dueSummary]
  );

  const kpiItems: KpiStripItem[] = useMemo(() => {
    const items: KpiStripItem[] = [];

    if (canSeeDues) {
      items.push({
        id: "overdue",
        label: "Overdue fee accounts",
        value: dueSummary ? dueSummary.count : "—",
        badge:
          dueSummary && dueSummary.count > 0
            ? { text: "Action needed", tone: "warning" }
            : { text: "Checked", tone: "neutral" },
        primaryFact: dueSummary
          ? `${formatTaka(dueSummary.totalOutstanding)} total outstanding`
          : "Open Due reminders to load accounts",
        onClick: () => setUrlTab("dues"),
        active: activeTab === "dues",
      });
    }

    if (canSeeThreads) {
      items.push({
        id: "threads",
        label: "Open conversations",
        value: stats.openThreads,
        badge:
          stats.unreadMessages > 0
            ? { text: `${stats.unreadMessages} unread`, tone: "accent" }
            : { text: "All read", tone: "success" },
        primaryFact:
          stats.unreadThreads > 0
            ? `${stats.unreadThreads} threads awaiting staff reply`
            : "Two-way teacher and guardian inbox",
        onClick: () => setUrlTab("threads"),
        active: activeTab === "threads",
      });
    }

    items.push({
      id: "sent-today",
      label: "SMS sent today",
      value: stats.sentToday,
      primaryFact: `${stats.sentLast30Days} sent in last 30 days`,
      onClick: () => setUrlTab("logs"),
      active: activeTab === "logs",
    });

    items.push({
      id: "gateway",
      label: "SMS gateway",
      value: gateway?.configured
        ? gateway.provider.toUpperCase()
        : gateway?.mockMode
          ? "Mock"
          : "Manual",
      badge: gateway?.configured
        ? { text: "Active", tone: "success" }
        : { text: "SIM & WhatsApp", tone: "neutral" },
      primaryFact: gateway?.configured
        ? `Sender ID: ${gateway.senderId}`
        : "Direct Mobile SIM SMS & WhatsApp ready",
    });

    return items;
  }, [canSeeDues, canSeeThreads, dueSummary, stats, gateway, activeTab, setUrlTab]);

  if (roleLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-16 w-full rounded-xl" />
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        icon={MessageSquare}
        title={ROUTE_TERMINOLOGY["/administration/messages"].title}
        subtitle={
          canSeeDues
            ? "Send due fee reminders, attendance and exam alerts, broadcasts, and reply to guardian conversations."
            : "Send attendance and exam alerts, class broadcasts, and reply to guardian conversations."
        }
        actions={
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => {
                setRefreshSignal((n) => n + 1);
                void loadSummary();
              }}
              aria-label="Refresh messaging summary"
              className="h-10 w-10"
            >
              <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} />
            </Button>
            {canSeeThreads && (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setUrlTab("threads");
                  setNewThreadSignal((n) => n + 1);
                }}
                className="h-10 px-4 gap-1.5"
              >
                <Plus className="size-4" />
                Start conversation
              </Button>
            )}
          </div>
        }
      />

      <KpiStrip
        items={kpiItems}
        columns={kpiItems.length >= 4 ? 4 : kpiItems.length === 3 ? 3 : 2}
        ariaLabel="Messaging overview"
      />

      <VercelTabs
        tabs={tabsWithBadges}
        activeTab={activeTab}
        onTabChange={(id) => {
          if (id !== "threads") {
            setNewThreadSignal(0);
          }
          setUrlTab(id as MessageTabId);
        }}
        panelIdPrefix="messages-panel"
      />

      <div
        role="tabpanel"
        id={`messages-panel-${activeTab}`}
        aria-labelledby={`tab-${activeTab}`}
      >
        {activeTab === "dues" && canSeeDues && (
          <DueRemindersTab
            classes={classes}
            schoolName={schoolName}
            initialClassName={searchParams.get("class_name") || "all"}
            initialMonth={searchParams.get("month") || "all"}
            initialYear={searchParams.get("year") || undefined}
            onStatsChange={setDueSummary}
            onDispatched={handleDispatched}
          />
        )}

        {activeTab === "compose" && (
          <ComposeBroadcastTab
            classes={classes}
            schoolName={schoolName}
            canMessageStaff={canMessageStaff}
            canDirectPhone={canDirectPhone}
            onDispatched={handleDispatched}
          />
        )}

        {activeTab === "alerts" && canSeeAlerts && (
          <AttendanceExamAlertsTab
            classes={classes}
            schoolName={schoolName}
            canSeeAttendance={canSeeAttendanceAlerts}
            canSeeExams={canSeeExamAlerts}
            initialSection={initialAlertSection}
            initialClassId={searchParams.get("class_id") || "all"}
            initialExamId={searchParams.get("exam_id") || "all"}
            onDispatched={handleDispatched}
          />
        )}

        {activeTab === "threads" && canSeeThreads && (
          <ConversationsTab
            classes={classes}
            teachers={teachers}
            openNewDialogSignal={newThreadSignal}
            onStatsRefresh={() => void loadSummary()}
          />
        )}

        {activeTab === "logs" && <DeliveryLogTab refreshSignal={refreshSignal} />}
      </div>
    </div>
  );
}

export default function MessagesCenterPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <Skeleton className="h-16 w-full rounded-xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-96 w-full rounded-2xl" />
        </div>
      }
    >
      <MessagesCenterContent />
    </Suspense>
  );
}
