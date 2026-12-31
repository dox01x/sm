"use client";

import React from "react";
import { BookOpen, ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { PortalHifzLog, PortalStudyMaterial } from "@/lib/portal/types";

interface PortalStudyTabProps {
  studyMaterials: PortalStudyMaterial[];
  hifzProgress: PortalHifzLog[];
}

export function PortalStudyTab({ studyMaterials, hifzProgress }: PortalStudyTabProps) {
  const latestHifz = hifzProgress[0] ?? null;

  return (
    <div className="space-y-5">
      {/* Hifz / Nazera Section (shown when records exist) */}
      {hifzProgress.length > 0 && (
        <Card className="border-border bg-card">
          <CardHeader className="pb-3">
            <CardTitle className="text-[16px] font-semibold flex items-center justify-between gap-2">
              <span>Hifz & Nazera Progress</span>
              {latestHifz && (
                <span className="text-[13px] font-medium text-primary tabular-nums">
                  {latestHifz.completed_paras} / 30 Paras Completed
                </span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13.5px]">
                <thead>
                  <tr className="border-b border-border text-[12.5px] text-text-secondary">
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 px-3">Para / Surah</th>
                    <th className="py-2 px-3">Sabaq</th>
                    <th className="py-2 px-3">Sabqi & Amukhta</th>
                    <th className="py-2 pl-3 text-right">Quality</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {hifzProgress.slice(0, 15).map((h) => (
                    <tr key={h.id}>
                      <td className="py-2.5 pr-3 tabular-nums text-text-secondary whitespace-nowrap">
                        {h.log_date}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-foreground">
                        {h.para_number ? `Para ${h.para_number}` : h.track_type}
                        {h.surah_name ? ` · ${h.surah_name}` : ""}
                      </td>
                      <td className="py-2.5 px-3 text-foreground">{h.sabaq || "—"}</td>
                      <td className="py-2.5 px-3 text-text-secondary">
                        {[h.sabqi ? `Sabqi: ${h.sabqi}` : null, h.amukhta ? `Amukhta: ${h.amukhta}` : null]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </td>
                      <td className="py-2.5 pl-3 text-right capitalize font-medium text-foreground">
                        {h.quality_rating.replace(/_/g, " ")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Homework & Syllabus Section */}
      <Card className="border-border bg-card">
        <CardHeader className="pb-3">
          <CardTitle className="text-[16px] font-semibold">Homework & Syllabus</CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          {studyMaterials.length === 0 ? (
            <div className="py-10 text-center">
              <BookOpen className="size-7 text-text-muted mx-auto mb-2" strokeWidth={1.5} />
              <p className="text-[14px] font-medium text-foreground">No homework or syllabus posted yet</p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {studyMaterials.map((item) => (
                <div key={item.id} className="py-3.5 first:pt-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                    <Badge variant="neutral" className="capitalize">
                      {item.material_type.replace(/_/g, " ")}
                    </Badge>
                    {item.subjects?.name && (
                      <span className="font-medium text-primary">{item.subjects.name}</span>
                    )}
                    {item.due_date && (
                      <span className="text-text-muted tabular-nums">Due: {item.due_date}</span>
                    )}
                  </div>
                  <p className="text-[14.5px] font-semibold text-foreground">{item.title}</p>
                  <p className="text-[13.5px] text-text-secondary whitespace-pre-wrap">
                    {item.description}
                  </p>
                  <div className="flex items-center gap-3 text-[12px] text-text-muted pt-0.5">
                    <span>By {item.created_by_name || "Teacher"}</span>
                    <span className="tabular-nums">{item.created_at?.slice(0, 10)}</span>
                    {item.attachment_url && /^https?:\/\//i.test(item.attachment_url) && (
                      <a
                        href={item.attachment_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-primary hover:underline font-medium"
                      >
                        <ExternalLink className="size-3" />
                        Open Attachment
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
