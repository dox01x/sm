"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import {
  Drawer,
  DrawerBody,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatTaka } from "@/lib/finance-utils";
import type { TransactionItem } from "./types";

interface Props {
  transaction: TransactionItem | null;
  isOpen: boolean;
  onClose: () => void;
}

export function DrilldownModal({ transaction, isOpen, onClose }: Props) {
  if (!transaction) return null;

  return (
    <Drawer open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DrawerContent side="right" size="sm">
        <DrawerHeader>
          <DrawerTitle>Payment Receipt</DrawerTitle>
          <DrawerDescription className="font-mono tabular-nums">
            Receipt #{transaction.receiptNumber}
          </DrawerDescription>
        </DrawerHeader>

        <DrawerBody className="space-y-5">
          <div className="p-4 rounded-xl bg-surface-sunken/80 border border-border">
            <p className="text-[11px] font-medium uppercase tracking-wider text-text-muted">
              Amount Collected
            </p>
            <p className="kpi-value text-[28px] text-[var(--success-text)] mt-1">
              {formatTaka(transaction.amount)}
            </p>
            <div className="mt-2.5 flex items-center gap-2">
              <Badge
                variant={transaction.method === "ONLINE" ? "info" : "neutral"}
                dot
                className="text-[11px] uppercase"
              >
                {transaction.method}
              </Badge>
              <span className="text-xs text-text-muted tabular-nums">
                {transaction.formattedDate}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card divide-y divide-border">
            <div className="flex justify-between items-center px-4 py-3 text-[13px]">
              <span className="text-text-muted">Student Name</span>
              <span className="font-semibold text-foreground">
                {transaction.studentName}
              </span>
            </div>
            {transaction.roll && (
              <div className="flex justify-between items-center px-4 py-3 text-[13px]">
                <span className="text-text-muted">Roll Number</span>
                <span className="font-mono font-medium text-foreground tabular-nums">
                  {transaction.roll}
                </span>
              </div>
            )}
            <div className="flex justify-between items-center px-4 py-3 text-[13px]">
              <span className="text-text-muted">Class</span>
              <span className="font-medium text-foreground">
                {transaction.className}
              </span>
            </div>
            <div className="flex justify-between items-center px-4 py-3 text-[13px]">
              <span className="text-text-muted">Fee Type</span>
              <span className="font-medium text-foreground capitalize">
                {transaction.feeType}
              </span>
            </div>
            <div className="flex justify-between items-center px-4 py-3 text-[13px]">
              <span className="text-text-muted">Status</span>
              <Badge variant="success" dot className="text-[11px] capitalize">
                {transaction.status}
              </Badge>
            </div>
          </div>
        </DrawerBody>

        <DrawerFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button asChild className="gap-1.5">
            <Link href="/finance/tuition/collect">
              Collect Fee <ArrowRight className="size-4" strokeWidth={1.75} />
            </Link>
          </Button>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
