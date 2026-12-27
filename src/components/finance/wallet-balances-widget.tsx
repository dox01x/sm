"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, ArrowLeftRight, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { DatePicker } from "@/components/ui/date-picker";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { SURFACE_CARD } from "@/components/ui/surface";
import { getDhakaDateString } from "@/lib/date-utils";
import { cn } from "@/lib/utils";

type WalletKey = "cash" | "bkash" | "nagad" | "bank" | "other";

const WALLET_LABELS: Record<WalletKey, string> = {
  cash: "Cash",
  bkash: "bKash",
  nagad: "Nagad",
  bank: "Bank",
  other: "Other",
};

interface WalletBreakdownRow {
  wallet: WalletKey;
  fee_in: number;
  other_in: number;
  transfers_in: number;
  expense_out: number;
  salary_out: number;
  transfers_out: number;
  balance: number;
}

export interface WalletBalancesWidgetProps {
  initialWallets?: Record<WalletKey, number> | null;
  initialBreakdown?: WalletBreakdownRow[];
}

export function WalletBalancesWidget({
  initialWallets,
  initialBreakdown,
}: WalletBalancesWidgetProps = {}) {
  const router = useRouter();
  const hasInitial = Boolean(initialWallets);
  const [wallets, setWallets] = useState<Record<WalletKey, number>>(
    initialWallets ?? {
      cash: 0,
      bkash: 0,
      nagad: 0,
      bank: 0,
      other: 0,
    }
  );
  const [breakdown, setBreakdown] = useState<WalletBreakdownRow[]>(
    initialBreakdown ?? []
  );
  const [loading, setLoading] = useState(!hasInitial);
  const [moveOpen, setMoveOpen] = useState(false);
  const [fromWallet, setFromWallet] = useState<WalletKey>("cash");
  const [toWallet, setToWallet] = useState<WalletKey>("bank");
  const [amount, setAmount] = useState("");
  const [transferDate, setTransferDate] = useState(getDhakaDateString());
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/finance/wallets");
      const json = (await res.json()) as {
        success?: boolean;
        wallets?: Record<WalletKey, number>;
        breakdown?: WalletBreakdownRow[];
      };
      if (json.success && json.wallets) {
        setWallets(json.wallets);
        setBreakdown(json.breakdown ?? []);
      }
    } catch {
      // keep silent on dashboard embed if migration not yet applied
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialWallets) {
      setWallets(initialWallets);
      setBreakdown(initialBreakdown ?? []);
      setLoading(false);
    }
  }, [initialWallets, initialBreakdown]);

  useEffect(() => {
    if (hasInitial) return;
    void load();
  }, [hasInitial, load]);

  const handleMoveMoney = async () => {
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) {
      toast.error("Enter a valid positive amount");
      return;
    }
    if (fromWallet === toWallet) {
      toast.error("Select two different wallets");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/finance/wallets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          from_wallet: fromWallet,
          to_wallet: toWallet,
          amount: num,
          transfer_date: transferDate,
          reference: reference.trim() || null,
          note: note.trim() || null,
        }),
      });
      const json = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) throw new Error(json.error || "Transfer failed");
      toast.success(`Moved BDT ${num.toLocaleString()} from ${WALLET_LABELS[fromWallet]} to ${WALLET_LABELS[toWallet]}`);
      setMoveOpen(false);
      setAmount("");
      setReference("");
      setNote("");
      await load();
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Transfer failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={cn(SURFACE_CARD, "p-5 space-y-4")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Wallet className="size-4 text-primary" />
          <h3 className="text-base font-semibold text-foreground">In hand now</h3>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => setMoveOpen(true)} className="gap-1.5">
          <ArrowLeftRight className="size-4" /> Move money
        </Button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {(Object.keys(WALLET_LABELS) as WalletKey[]).map((key) => {
          const bal = Number(wallets[key] || 0);
          const isNeg = bal < 0;
          return (
            <div
              key={key}
              className={cn(
                "rounded-xl border p-3.5",
                isNeg ? "border-destructive/40 bg-destructive/5" : "border-border bg-surface-sunken/40"
              )}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-semibold text-text-secondary">{WALLET_LABELS[key]}</span>
                {isNeg && <AlertTriangle className="size-3.5 text-destructive" />}
              </div>
              <p className={cn("mt-1.5 text-lg font-semibold tabular-nums", isNeg ? "text-destructive" : "text-foreground")}>
                {loading ? "..." : `BDT ${bal.toLocaleString()}`}
              </p>
              {isNeg && <Badge variant="destructive" className="mt-1 text-[13px]">Negative</Badge>}
            </div>
          );
        })}
      </div>

      {breakdown.length > 0 && (
        <details className="pt-1">
          <summary className="text-xs font-semibold text-[var(--link)] cursor-pointer select-none">
            How it adds up (reconciliation)
          </summary>
          <div className="mt-3 overflow-x-auto">
            <Table containerClassName="border-0 rounded-none shadow-none bg-transparent">
              <TableHeader>
                <TableRow>
                  <TableHead>Wallet</TableHead>
                  <TableHead className="text-right">Fee in</TableHead>
                  <TableHead className="text-right">Other in</TableHead>
                  <TableHead className="text-right">Transfers in</TableHead>
                  <TableHead className="text-right">Expense</TableHead>
                  <TableHead className="text-right">Salary</TableHead>
                  <TableHead className="text-right">Transfers out</TableHead>
                  <TableHead className="text-right">Balance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {breakdown.map((b) => (
                  <TableRow key={b.wallet}>
                    <TableCell className="font-medium">{WALLET_LABELS[b.wallet]}</TableCell>
                    <TableCell className="text-right tabular-nums">BDT {b.fee_in.toLocaleString()}</TableCell>
                    <TableCell className="text-right tabular-nums">BDT {b.other_in.toLocaleString()}</TableCell>
                    <TableCell className="text-right tabular-nums">BDT {b.transfers_in.toLocaleString()}</TableCell>
                    <TableCell className="text-right tabular-nums">BDT {b.expense_out.toLocaleString()}</TableCell>
                    <TableCell className="text-right tabular-nums">BDT {b.salary_out.toLocaleString()}</TableCell>
                    <TableCell className="text-right tabular-nums">BDT {b.transfers_out.toLocaleString()}</TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">BDT {b.balance.toLocaleString()}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </details>
      )}

      <Dialog open={moveOpen} onOpenChange={setMoveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Move money between wallets</DialogTitle>
            <DialogDescription>
              Record an internal transfer such as depositing cash into the bank account.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>From wallet</Label>
                <Select value={fromWallet} onValueChange={(v) => setFromWallet(v as WalletKey)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(WALLET_LABELS) as WalletKey[]).map((k) => (
                      <SelectItem key={k} value={k}>{WALLET_LABELS[k]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>To wallet</Label>
                <Select value={toWallet} onValueChange={(v) => setToWallet(v as WalletKey)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(WALLET_LABELS) as WalletKey[]).map((k) => (
                      <SelectItem key={k} value={k}>{WALLET_LABELS[k]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Amount (BDT)</Label>
                <Input type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} className="tabular-nums" />
              </div>
              <div className="space-y-1.5">
                <Label>Transfer date</Label>
                <DatePicker value={transferDate} onChange={(v) => setTransferDate(v || transferDate)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Reference (optional)</Label>
              <Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Deposit slip or transaction ID" />
            </div>
            <div className="space-y-1.5">
              <Label>Note (optional)</Label>
              <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason for transfer" />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setMoveOpen(false)}>Cancel</Button>
            <Button type="button" onClick={handleMoveMoney} disabled={submitting}>
              {submitting ? "Moving..." : "Confirm transfer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
