"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowDownUp,
  Loader2,
  Package,
  Plus,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  SURFACE_MASTHEAD_OUTLINE,
  SURFACE_MASTHEAD_PRIMARY,
} from "@/components/ui/surface";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TableSkeleton } from "@/components/feedback/table-skeleton";
import { formatTaka } from "@/lib/finance-utils";
import { cn } from "@/lib/utils";

interface InventoryItem {
  id: string;
  sku?: string | null;
  name: string;
  category: string;
  unit: string;
  quantity_in_stock: number;
  reorder_level: number;
  unit_price: number;
  location: string;
}

interface InventoryTx {
  id: string;
  item_id: string;
  transaction_type: "stock_in" | "stock_out" | "adjustment";
  quantity: number;
  unit_price: number;
  recipient_name: string;
  reference_note: string;
  transaction_date: string;
  inventory_items?: { name?: string; unit?: string; category?: string } | null;
}

export function InventoryClient() {
  const [tab, setTab] = useState<"stock" | "transactions">("stock");
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [transactions, setTransactions] = useState<InventoryTx[]>([]);

  // Add item modal
  const [itemOpen, setItemOpen] = useState(false);
  const [sku, setSku] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState<"books" | "uniforms" | "stationery" | "furniture" | "electronics" | "other">("uniforms");
  const [unit, setUnit] = useState("pcs");
  const [qty, setQty] = useState("0");
  const [reorder, setReorder] = useState("10");
  const [price, setPrice] = useState("0");
  const [location, setLocation] = useState("Store Room");

  // Stock movement modal
  const [txOpen, setTxOpen] = useState(false);
  const [txItemId, setTxItemId] = useState("");
  const [txType, setTxType] = useState<"stock_in" | "stock_out" | "adjustment">("stock_in");
  const [txQty, setTxQty] = useState("1");
  const [txRecipient, setTxRecipient] = useState("");
  const [txNote, setTxNote] = useState("");

  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/inventory", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to load inventory");
      setItems((json.items ?? []) as InventoryItem[]);
      setTransactions((json.transactions ?? []) as InventoryTx[]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load inventory");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entity: "item",
          sku: sku.trim() || null,
          name: name.trim(),
          category,
          unit: unit.trim() || "pcs",
          quantity_in_stock: Number(qty || 0),
          reorder_level: Number(reorder || 5),
          unit_price: Number(price || 0),
          location: location.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to add item");
      toast.success("Inventory item added");
      setItemOpen(false);
      setSku("");
      setName("");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add item");
    } finally {
      setSaving(false);
    }
  };

  const handleTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txItemId) {
      toast.error("Please select an inventory item");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entity: "transaction",
          item_id: txItemId,
          transaction_type: txType,
          quantity: Number(txQty),
          recipient_name: txRecipient.trim(),
          reference_note: txNote.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to update stock");
      toast.success(`Stock updated (Current balance: ${json.new_stock})`);
      setTxOpen(false);
      setTxRecipient("");
      setTxNote("");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update stock");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={ROUTE_TERMINOLOGY["/inventory"].title}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={loadData}
              disabled={loading}
              className={SURFACE_MASTHEAD_OUTLINE}
            >
              <RefreshCw className={cn("size-4", loading && "animate-spin")} aria-hidden="true" />
              <span>Refresh</span>
            </Button>
            <Button
              type="button"
              variant={items.length === 0 ? "default" : "outline"}
              size="sm"
              onClick={() => setItemOpen(true)}
              className={items.length === 0 ? SURFACE_MASTHEAD_PRIMARY : SURFACE_MASTHEAD_OUTLINE}
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Add item</span>
            </Button>
            {items.length > 0 && (
              <Button
                type="button"
                size="sm"
                onClick={() => setTxOpen(true)}
                className={SURFACE_MASTHEAD_PRIMARY}
              >
                <ArrowDownUp className="size-4" aria-hidden="true" />
                <span>Stock in / out</span>
              </Button>
            )}
          </>
        }
      />

      <SegmentedControl<"stock" | "transactions">
        ariaLabel="Inventory view mode"
        size="sm"
        value={tab}
        onValueChange={setTab}
        options={[
          { value: "stock", label: "Current Stock" },
          { value: "transactions", label: "Movement Ledger" },
        ]}
      />

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-4">
              <TableSkeleton rows={5} columns={5} />
            </div>
          ) : tab === "stock" ? (
            items.length === 0 ? (
              <div className="py-14 text-center px-6">
                <Package className="size-8 text-text-muted mx-auto mb-3" strokeWidth={1.5} />
                <p className="text-[15px] font-medium text-foreground">No inventory items added</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-surface-sunken/85 text-[13px] font-semibold text-text-muted">
                      <th className="py-3 px-4">Item & SKU</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4">Location</th>
                      <th className="py-3 px-4 text-right">Unit Price</th>
                      <th className="py-3 px-4 text-right">In Stock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-[14px]">
                    {items.map((item) => {
                      const low = item.quantity_in_stock <= item.reorder_level;
                      return (
                        <tr key={item.id} className="hover:bg-[var(--primary-pale)]/55 dark:hover:bg-[var(--accent)]/40 transition-colors">
                          <td className="py-3 px-4">
                            <div className="font-medium text-foreground">{item.name}</div>
                            {item.sku && <div className="text-[12px] font-mono text-text-muted">{item.sku}</div>}
                          </td>
                          <td className="py-3 px-4 capitalize text-text-secondary">{item.category}</td>
                          <td className="py-3 px-4 text-text-secondary">{item.location || "—"}</td>
                          <td className="py-3 px-4 text-right tabular-nums">{formatTaka(item.unit_price)}</td>
                          <td className="py-3 px-4 text-right tabular-nums">
                            <span
                              className={cn(
                                "font-semibold",
                                low ? "text-[var(--warning-text)]" : "text-foreground"
                              )}
                            >
                              {item.quantity_in_stock} {item.unit}
                            </span>
                            {low && <span className="block text-[11.5px] text-[var(--warning-text)]">Low stock</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : transactions.length === 0 ? (
            <div className="py-14 text-center text-text-secondary">No stock movements recorded yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-surface-sunken/85 text-[13px] font-semibold text-text-muted">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Item</th>
                    <th className="py-3 px-4">Movement</th>
                    <th className="py-3 px-4 text-right">Quantity</th>
                    <th className="py-3 px-4">Recipient / Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-[14px]">
                  {transactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-[var(--primary-pale)]/55 dark:hover:bg-[var(--accent)]/40 transition-colors">
                      <td className="py-3 px-4 tabular-nums text-text-secondary">{tx.transaction_date}</td>
                      <td className="py-3 px-4 font-medium text-foreground">
                        {tx.inventory_items?.name || "Item"}
                      </td>
                      <td className="py-3 px-4 capitalize text-text-secondary">
                        {tx.transaction_type.replace(/_/g, " ")}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold tabular-nums">
                        {tx.transaction_type === "stock_in" ? "+" : tx.transaction_type === "stock_out" ? "-" : "="}
                        {tx.quantity} {tx.inventory_items?.unit || ""}
                      </td>
                      <td className="py-3 px-4 text-text-secondary">
                        {[tx.recipient_name, tx.reference_note].filter(Boolean).join(" · ") || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Item Dialog */}
      <Dialog open={itemOpen} onOpenChange={setItemOpen}>
        <DialogContent aria-describedby={undefined} className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add inventory item</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddItem} className="space-y-4 py-1">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="inv-name">Item Name</Label>
                <Input id="inv-name" value={name} onChange={(e) => setName(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="inv-sku">SKU / Code (Optional)</Label>
                <Input id="inv-sku" value={sku} onChange={(e) => setSku(e.target.value)} placeholder="UNI-M-01" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="inv-cat">Category</Label>
                <Select
                  value={category}
                  onValueChange={(v) => setCategory(v as typeof category)}
                >
                  <SelectTrigger id="inv-cat" aria-label="Category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="books">Books</SelectItem>
                    <SelectItem value="uniforms">Uniforms</SelectItem>
                    <SelectItem value="stationery">Stationery</SelectItem>
                    <SelectItem value="furniture">Furniture</SelectItem>
                    <SelectItem value="electronics">Electronics</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="inv-unit">Unit</Label>
                <Input id="inv-unit" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="pcs" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="inv-price">Unit Price (BDT)</Label>
                <Input id="inv-price" type="number" min="0" value={price} onChange={(e) => setPrice(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="inv-qty">Opening Stock</Label>
                <Input id="inv-qty" type="number" min="0" value={qty} onChange={(e) => setQty(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="inv-reorder">Reorder Alert</Label>
                <Input id="inv-reorder" type="number" min="0" value={reorder} onChange={(e) => setReorder(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="inv-loc">Location</Label>
                <Input id="inv-loc" value={location} onChange={(e) => setLocation(e.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setItemOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                <span>Save item</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Stock Movement Dialog */}
      <Dialog open={txOpen} onOpenChange={setTxOpen}>
        <DialogContent aria-describedby={undefined} className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Record stock movement</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleTransaction} className="space-y-4 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="tx-item">Item</Label>
              <Select
                value={txItemId || undefined}
                onValueChange={setTxItemId}
              >
                <SelectTrigger id="tx-item" aria-label="Item">
                  <SelectValue placeholder="Select item" />
                </SelectTrigger>
                <SelectContent>
                  {items.map((i) => (
                    <SelectItem key={i.id} value={i.id}>
                      {i.name} (In stock: {i.quantity_in_stock} {i.unit})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="tx-type">Movement Type</Label>
                <Select
                  value={txType}
                  onValueChange={(v) => setTxType(v as typeof txType)}
                >
                  <SelectTrigger id="tx-type" aria-label="Movement Type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="stock_in">Stock In (Received)</SelectItem>
                    <SelectItem value="stock_out">Stock Out (Issued)</SelectItem>
                    <SelectItem value="adjustment">Set Exact Count</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tx-qty">Quantity</Label>
                <Input
                  id="tx-qty"
                  type="number"
                  min="1"
                  value={txQty}
                  onChange={(e) => setTxQty(e.target.value)}
                  required
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tx-rec">Recipient / Supplier (Optional)</Label>
              <Input
                id="tx-rec"
                value={txRecipient}
                onChange={(e) => setTxRecipient(e.target.value)}
                placeholder="Student name, department, or vendor"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tx-note">Reference Note</Label>
              <Input
                id="tx-note"
                value={txNote}
                onChange={(e) => setTxNote(e.target.value)}
                placeholder="Invoice number or distribution note"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setTxOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                <span>Record movement</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
