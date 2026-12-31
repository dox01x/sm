"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Download,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  SURFACE_MASTHEAD_OUTLINE,
  SURFACE_MASTHEAD_PRIMARY,
} from "@/components/ui/surface";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { TableSkeleton } from "@/components/feedback/table-skeleton";
import { cn } from "@/lib/utils";

interface BackupTableInfo {
  key: string;
  label: string;
  group: string;
  count: number;
  available: boolean;
}

export function BackupClient() {
  const [tables, setTables] = useState<BackupTableInfo[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [downloadingJson, setDownloadingJson] = useState(false);
  const [downloadingCsvKey, setDownloadingCsvKey] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/settings/backup?format=summary", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load database summary");
      }
      const list = (json.tables ?? []) as BackupTableInfo[];
      setTables(list);
      setSelectedKeys(new Set(list.filter((t) => t.available).map((t) => t.key)));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load backup summary");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const totalRows = useMemo(
    () => tables.reduce((s, t) => s + (t.available ? t.count : 0), 0),
    [tables]
  );

  const availableCount = useMemo(
    () => tables.filter((t) => t.available).length,
    [tables]
  );

  const toggleTable = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleDownloadJson = async () => {
    const keys = Array.from(selectedKeys);
    if (keys.length === 0) {
      toast.error("Select at least one table to export");
      return;
    }

    setDownloadingJson(true);
    try {
      const res = await fetch(
        `/api/settings/backup?format=json&tables=${encodeURIComponent(keys.join(","))}`
      );
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error((errJson as { error?: string }).error || "Backup download failed");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const disposition = res.headers.get("Content-Disposition") || "";
      const match = disposition.match(/filename="([^"]+)"/);
      a.download = match ? match[1] : `basurhat-madrasah-backup.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`Downloaded JSON backup (${keys.length} tables)`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Backup download failed");
    } finally {
      setDownloadingJson(false);
    }
  };

  const handleDownloadCsv = async (tableKey: string) => {
    setDownloadingCsvKey(tableKey);
    try {
      const res = await fetch(
        `/api/settings/backup?format=csv&table=${encodeURIComponent(tableKey)}`
      );
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error((errJson as { error?: string }).error || "CSV export failed");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `bmm-${tableKey}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${tableKey} as CSV`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "CSV export failed");
    } finally {
      setDownloadingCsvKey(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={ROUTE_TERMINOLOGY["/settings/backup"].title}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={loadSummary}
              disabled={loading}
              className={SURFACE_MASTHEAD_OUTLINE}
            >
              <RefreshCw className={cn("size-4", loading && "animate-spin")} aria-hidden="true" />
              <span>Refresh counts</span>
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleDownloadJson}
              disabled={downloadingJson || selectedKeys.size === 0}
              className={SURFACE_MASTHEAD_PRIMARY}
            >
              {downloadingJson ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="size-4" aria-hidden="true" />
              )}
              <span>Download JSON backup ({selectedKeys.size})</span>
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-[13px] font-medium text-text-secondary">Active tables</p>
            <p className="mt-1 text-[28px] font-medium text-foreground tabular-nums">
              {availableCount}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[13px] font-medium text-text-secondary">Selected for JSON export</p>
            <p className="mt-1 text-[28px] font-medium text-primary tabular-nums">
              {selectedKeys.size}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[13px] font-medium text-text-secondary">Total archived records</p>
            <p className="mt-1 text-[28px] font-medium text-foreground tabular-nums">
              {totalRows.toLocaleString()}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-4">
              <TableSkeleton rows={8} columns={5} />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-surface-sunken/85 text-[13px] font-semibold text-text-muted">
                    <th className="py-3 px-4 w-10">
                      <Checkbox
                        aria-label="Select all available tables"
                        checked={
                          availableCount > 0 && selectedKeys.size === availableCount
                        }
                        onCheckedChange={(checked) => {
                          if (checked === true) {
                            setSelectedKeys(
                              new Set(tables.filter((t) => t.available).map((t) => t.key))
                            );
                          } else {
                            setSelectedKeys(new Set());
                          }
                        }}
                      />
                    </th>
                    <th className="py-3 px-4">Dataset</th>
                    <th className="py-3 px-4">Module</th>
                    <th className="py-3 px-4 text-right">Records</th>
                    <th className="py-3 px-4 text-right">CSV Export</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-[14px]">
                  {tables.map((t) => (
                    <tr key={t.key} className="hover:bg-[var(--primary-pale)]/55 dark:hover:bg-[var(--accent)]/40 transition-colors">
                      <td className="py-3 px-4">
                        <Checkbox
                          disabled={!t.available}
                          checked={selectedKeys.has(t.key)}
                          onCheckedChange={() => toggleTable(t.key)}
                          aria-label={`Include ${t.label}`}
                        />
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-foreground">
                          {t.label}
                        </div>
                        <div className="text-[12px] font-mono text-text-muted">{t.key}</div>
                      </td>
                      <td className="py-3 px-4 text-text-secondary">{t.group}</td>
                      <td className="py-3 px-4 text-right font-medium tabular-nums">
                        {t.available ? (
                          t.count.toLocaleString()
                        ) : (
                          <span className="text-[12px] text-text-muted">Migration pending</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={!t.available || downloadingCsvKey === t.key}
                          onClick={() => handleDownloadCsv(t.key)}
                        >
                          {downloadingCsvKey === t.key ? (
                            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <FileSpreadsheet className="size-3.5" aria-hidden="true" />
                          )}
                          <span>CSV</span>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
