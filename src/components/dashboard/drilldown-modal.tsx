"use client";

import Link from "next/link";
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
          <DrawerTitle>Payment receipt</DrawerTitle>
          <DrawerDescription className="tabular-nums">
            Receipt #{transaction.receiptNumber}
          </DrawerDescription>
        </DrawerHeader>

        <DrawerBody className="space-y-5">
          <div className="pb-4 border-b border-border">
            <p className="text-[13px] font-semibold text-text-muted">
              Amount collected
            </p>
            <p className="kpi-value text-[30px] text-[var(--success-text)] mt-1 tabular-nums">
              {formatTaka(transaction.amount)}
            </p>
            <div className="mt-2.5 flex items-center gap-2">
              <Badge
                variant={transaction.method === "ONLINE" ? "info" : "neutral"}
                dot
                className="text-[13px]"
              >
                {transaction.method}
              </Badge>
              <span className="text-[13px] text-text-muted tabular-nums">
                {transaction.formattedDate}
              </span>
            </div>
          </div>

          <div className="divide-y divide-border border-b border-border">
            <div className="flex justify-between items-start gap-4 py-3 text-[14px]">
              <span className="text-text-muted shrink-0">Student name</span>
              <span className="font-semibold text-foreground text-right break-words min-w-0">
                {transaction.studentName}
              </span>
            </div>
            {transaction.roll && (
              <div className="flex justify-between items-start gap-4 py-3 text-[14px]">
                <span className="text-text-muted shrink-0">Roll number</span>
                <span className="font-medium text-foreground tabular-nums text-right break-words min-w-0">
                  {transaction.roll}
                </span>
              </div>
            )}
            <div className="flex justify-between items-start gap-4 py-3 text-[14px]">
              <span className="text-text-muted shrink-0">Class</span>
              <span className="font-medium text-foreground text-right break-words min-w-0">
                {transaction.className}
              </span>
            </div>
            <div className="flex justify-between items-start gap-4 py-3 text-[14px]">
              <span className="text-text-muted shrink-0">Fee type</span>
              <span className="font-medium text-foreground capitalize text-right break-words min-w-0">
                {transaction.feeType}
              </span>
            </div>
            <div className="flex justify-between items-center gap-4 py-3 text-[14px]">
              <span className="text-text-muted shrink-0">Status</span>
              <Badge variant="success" dot className="text-[13px] capitalize shrink-0">
                {transaction.status}
              </Badge>
            </div>
          </div>
        </DrawerBody>

        <DrawerFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button asChild>
            <Link href="/finance/payments">Open payment ledger</Link>
          </Button>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
