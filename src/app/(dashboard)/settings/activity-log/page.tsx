"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Download, History, Search, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { DatePicker } from "@/components/ui/date-picker";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { SURFACE_CARD } from "@/components/ui/surface";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { DYNAMIC_PERMISSION_MODULES } from "@/lib/rbac/permissions-map";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { formatDhakaDate } from "@/lib/date-utils";
import { csvRow } from "@/lib/csv";
import { cn } from "@/lib/utils";

interface ActivityRow {
  id: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_role: string | null;
  action: string;
  module: string | null;
  target_table: string | null;
  target_id: string | null;
  summary: string | null;
  created_at: string;
}

export default function ActivityLogPage() {
  const { role } = useUserRole();
  const isSuperAdmin = role === "super_admin";

  const [rows, setRows] = useState<ActivityRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [moduleFilter, setModuleFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [search, setSearch] = useState("");

  const [clearOpen, setClearOpen] = useState(false);
  const [clearText, setClearText] = useState("");
  const [clearing, setClearing] = useState(false);

  const loadLogs = useCallback(async (targetPage: number) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ page: String(targetPage) });
      if (dateFrom) qs.set("from", dateFrom);
      if (dateTo) qs.set("to", dateTo);
      if (moduleFilter !== "all") qs.set("module", moduleFilter);
      if (roleFilter !== "all") qs.set("role", roleFilter);
      if (search.trim()) qs.set("q", search.trim());

      const res = await fetch(`/api/activity-log?${qs.toString()}`);
      const json = (await res.json()) as {
        success?: boolean;
        rows?: ActivityRow[];
        total?: number;
        error?: string;
      };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load activity log");
      }
      setRows(json.rows ?? []);
      setTotal(json.total ?? 0);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load activity log");
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, moduleFilter, roleFilter, search]);

  useEffect(() => {
    void loadLogs(page);
  }, [loadLogs, page]);

  const handleExportCsv = () => {
    const header = csvRow(["Date & Time", "Actor", "Role", "Action", "Module", "Entity", "Summary"]);
    const body = rows.map((r) =>
      csvRow([
        r.created_at,
        r.actor_name || "System",
        r.actor_role || "",
        r.action,
        r.module || "",
        r.target_table || "",
        r.summary || "",
      ])
    );
    const blob = new Blob([[header, ...body].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `activity-log-page-${page}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClearLog = async () => {
    if (clearText !== "CLEAR LOG") {
      toast.error('Type "CLEAR LOG" to confirm.');
      return;
    }
    setClearing(true);
    try {
      const res = await fetch("/api/activity-log", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: clearText }),
      });
      const json = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to clear log");
      toast.success("Activity log cleared");
      setClearOpen(false);
      setClearText("");
      setPage(1);
      await loadLogs(1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to clear log");
    } finally {
      setClearing(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / 50));

  return (
    <div className="space-y-6">
      <PageHeader
        icon={History}
        title={ROUTE_TERMINOLOGY["/settings/activity-log"].title}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" onClick={handleExportCsv} className="gap-1.5 min-h-11 sm:min-h-0">
              <Download className="size-4" /> Export CSV
            </Button>
            {isSuperAdmin && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setClearOpen(true)}
                className="gap-1.5 min-h-11 sm:min-h-0 text-destructive border-destructive/30 hover:bg-destructive/10"
              >
                <Trash2 className="size-4" /> Clear log
              </Button>
            )}
          </div>
        }
      />

      {/* Filter Bar */}
      <div className={cn(SURFACE_CARD, "p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3")}>
        <div className="relative lg:col-span-2">
          <Search className="size-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search actor, action, or summary..."
            className="pl-9"
          />
        </div>
        <DatePicker value={dateFrom} onChange={(v) => { setDateFrom(v); setPage(1); }} placeholder="From date" />
        <DatePicker value={dateTo} onChange={(v) => { setDateTo(v); setPage(1); }} placeholder="To date" />
        <div className="flex gap-2">
          <Select value={moduleFilter} onValueChange={(v) => { setModuleFilter(v); setPage(1); }}>
            <SelectTrigger aria-label="Filter by module">
              <SelectValue placeholder="Module" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All modules</SelectItem>
              {DYNAMIC_PERMISSION_MODULES.map((m) => (
                <SelectItem key={m.moduleKey} value={m.moduleKey}>
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={roleFilter} onValueChange={(v) => { setRoleFilter(v); setPage(1); }}>
            <SelectTrigger aria-label="Filter by role">
              <SelectValue placeholder="Role" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All roles</SelectItem>
              <SelectItem value="super_admin">Super Admin</SelectItem>
              <SelectItem value="admin">Admin</SelectItem>
              <SelectItem value="exam_controller">Exam Controller</SelectItem>
              <SelectItem value="accountant">Accountant</SelectItem>
              <SelectItem value="class_teacher">Class Teacher</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Results Table */}
      {rows.length === 0 && !loading ? (
        <EmptyState
          icon={History}
          title="No activity records found"
          description="Try widening the date range or clearing your search filters."
        />
      ) : (
        <div className={cn(SURFACE_CARD, "overflow-hidden")}>
          <Table containerClassName="border-0 rounded-none shadow-none bg-transparent">
            <TableHeader>
              <TableRow>
                <TableHead className="w-44">Date & time</TableHead>
                <TableHead className="w-48">Who</TableHead>
                <TableHead>What</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={3} className="py-10 text-center text-sm text-text-muted">
                    Loading activity log...
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="tabular-nums text-xs text-text-secondary whitespace-nowrap">
                      {formatDhakaDate(new Date(r.created_at), {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                      <div className="text-text-muted">
                        {new Date(r.created_at).toLocaleTimeString("en-GB", {
                          hour: "2-digit",
                          minute: "2-digit",
                          timeZone: "Asia/Dhaka",
                        })}
                      </div>
                    </TableCell>
                    <TableCell>
                      <p className="text-sm font-medium text-foreground">{r.actor_name || "System"}</p>
                      {(r.actor_role && r.actor_role !== "system") && (
                        <Badge variant="outline" className="text-xs mt-0.5 capitalize">
                          {r.actor_role.replace(/_/g, " ")}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                        <Badge variant="secondary" className="text-xs capitalize">
                          {r.action.toLowerCase().replace(/_/g, " ")}
                        </Badge>
                        {r.module && (
                          <span className="text-xs font-medium text-text-muted capitalize">
                            {r.module.replace(/_/g, " ")}
                          </span>
                        )}
                        {r.target_table && (
                          <span className="text-xs text-text-muted capitalize">
                            {r.module ? "· " : ""}
                            {r.target_table.replace(/_/g, " ")}
                          </span>
                        )}
                      </div>
                      {r.summary && <p className="text-sm text-foreground">{r.summary}</p>}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>

          <div className="p-4 border-t border-border flex items-center justify-between text-xs text-text-secondary">
            <span className="tabular-nums">
              Showing {rows.length} of {total} records (Page {page} of {totalPages})
            </span>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <Button type="button" variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          </div>
        </div>
      )}

      <Dialog open={clearOpen} onOpenChange={setClearOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Clear activity log</DialogTitle>
            <DialogDescription>
              This permanently clears the audit log history. Type <strong>CLEAR LOG</strong> below to confirm.
            </DialogDescription>
          </DialogHeader>
          <Input
            value={clearText}
            onChange={(e) => setClearText(e.target.value)}
            placeholder="CLEAR LOG"
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setClearOpen(false)}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" disabled={clearing || clearText !== "CLEAR LOG"} onClick={handleClearLog}>
              {clearing ? "Clearing..." : "Clear log"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
