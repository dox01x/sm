"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Fingerprint, MessageSquare, Save, ShieldCheck, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SURFACE_CARD } from "@/components/ui/surface";
import { cn } from "@/lib/utils";

type IntegrationKey = "biometric" | "sms" | "smtp" | "payment_gateways";

export function IntegrationsSettingsTab() {
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const [biometric, setBiometric] = useState({
    enabled: false,
    device_token: "",
    late_threshold_minutes: 15,
    absent_cutoff_time: "10:30",
    debounce_minutes: 5,
    shift_start_time: "08:00",
    entry_sms_enabled: false,
    exit_sms_enabled: false,
    entry_sms_template: "{student_name} checked in at {time}.",
    exit_sms_template: "{student_name} checked out at {time}.",
  });

  const [sms, setSms] = useState({
    provider: "bulksmsbd",
    api_key: "",
    sender_id: "BMM",
    send_url: "http://bulksmsbd.net/api/smsapi",
    balance_url: "http://bulksmsbd.net/api/getBalanceApi",
    enabled: false,
  });

  const [smtp, setSmtp] = useState({
    host: "",
    port: 587,
    user: "",
    from_email: "",
    from_name: "",
    secure: false,
  });

  const [gateways, setGateways] = useState({
    bkash: { active: false, sandbox: true, app_key: "", username: "" },
    sslcommerz: { active: false, sandbox: true, store_id: "" },
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/settings/integrations");
      const json = (await res.json()) as {
        success?: boolean;
        settings?: Array<{ key: string; config: Record<string, unknown> }>;
      };
      if (json.success && Array.isArray(json.settings)) {
        for (const s of json.settings) {
          if (s.key === "biometric") setBiometric((p) => ({ ...p, ...s.config }));
          if (s.key === "sms") setSms((p) => ({ ...p, ...s.config }));
          if (s.key === "smtp") setSmtp((p) => ({ ...p, ...s.config }));
          if (s.key === "payment_gateways") setGateways((p) => ({ ...p, ...(s.config as typeof p) }));
        }
      }
    } catch {
      // ignore if migration not yet applied
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (key: IntegrationKey, config: Record<string, unknown>) => {
    setSavingKey(key);
    try {
      const res = await fetch("/api/settings/integrations", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, config }),
      });
      const json = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to save");
      toast.success(`Saved ${key.replace(/_/g, " ")} settings`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save settings");
    } finally {
      setSavingKey(null);
    }
  };

  if (loading) {
    return <div className="p-6 text-sm text-text-muted">Loading integration settings...</div>;
  }

  return (
    <div className="space-y-6">
      {/* ZKTeco Biometric */}
      <div className={cn(SURFACE_CARD, "p-5 space-y-4")}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Fingerprint className="size-4 text-primary" />
            <h3 className="text-base font-semibold text-foreground">Biometric (ZKTeco ADMS)</h3>
          </div>
          <Switch
            checked={biometric.enabled}
            onCheckedChange={(v) => setBiometric((p) => ({ ...p, enabled: v }))}
          />
        </div>
        <p className="text-xs text-text-muted">
          Push endpoint: <code className="px-1.5 py-0.5 rounded bg-surface-sunken text-foreground">/api/iclock/cdata</code> (GET handshake &amp; POST ATTLOG).
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="space-y-1.5">
            <Label>Device token</Label>
            <Input value={biometric.device_token} onChange={(e) => setBiometric((p) => ({ ...p, device_token: e.target.value }))} placeholder="Shared secret token" />
          </div>
          <div className="space-y-1.5">
            <Label>Shift start time</Label>
            <Input type="time" value={biometric.shift_start_time} onChange={(e) => setBiometric((p) => ({ ...p, shift_start_time: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label>Late threshold (min)</Label>
            <Input type="number" value={biometric.late_threshold_minutes} onChange={(e) => setBiometric((p) => ({ ...p, late_threshold_minutes: Number(e.target.value) || 0 }))} />
          </div>
          <div className="space-y-1.5">
            <Label>Debounce repeat punches (min)</Label>
            <Input type="number" value={biometric.debounce_minutes} onChange={(e) => setBiometric((p) => ({ ...p, debounce_minutes: Number(e.target.value) || 1 }))} />
          </div>
        </div>
        <div className="flex justify-end">
          <Button type="button" size="sm" onClick={() => void save("biometric", biometric)} disabled={savingKey === "biometric"} className="gap-1.5">
            <Save className="size-4" /> Save biometric settings
          </Button>
        </div>
      </div>

      {/* SMS Gateway */}
      <div className={cn(SURFACE_CARD, "p-5 space-y-4")}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <MessageSquare className="size-4 text-primary" />
            <h3 className="text-base font-semibold text-foreground">SMS gateway (BulkSMSBD)</h3>
          </div>
          <Switch checked={sms.enabled} onCheckedChange={(v) => setSms((p) => ({ ...p, enabled: v }))} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="space-y-1.5">
            <Label>Sender ID</Label>
            <Input value={sms.sender_id} onChange={(e) => setSms((p) => ({ ...p, sender_id: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label>API key</Label>
            <Input type="password" value={sms.api_key} onChange={(e) => setSms((p) => ({ ...p, api_key: e.target.value }))} placeholder="Configured API key" />
          </div>
          <div className="space-y-1.5">
            <Label>Send URL</Label>
            <Input value={sms.send_url} onChange={(e) => setSms((p) => ({ ...p, send_url: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label>Balance URL</Label>
            <Input value={sms.balance_url} onChange={(e) => setSms((p) => ({ ...p, balance_url: e.target.value }))} />
          </div>
        </div>
        <div className="flex justify-end">
          <Button type="button" size="sm" onClick={() => void save("sms", sms)} disabled={savingKey === "sms"} className="gap-1.5">
            <Save className="size-4" /> Save SMS settings
          </Button>
        </div>
      </div>

      {/* SMTP Email */}
      <div className={cn(SURFACE_CARD, "p-5 space-y-4")}>
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-primary" />
          <h3 className="text-base font-semibold text-foreground">Email (SMTP)</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="space-y-1.5"><Label>Host</Label><Input value={smtp.host} onChange={(e) => setSmtp((p) => ({ ...p, host: e.target.value }))} placeholder="smtp.provider.net" /></div>
          <div className="space-y-1.5"><Label>Port</Label><Input type="number" value={smtp.port} onChange={(e) => setSmtp((p) => ({ ...p, port: Number(e.target.value) || 587 }))} /></div>
          <div className="space-y-1.5"><Label>Username</Label><Input value={smtp.user} onChange={(e) => setSmtp((p) => ({ ...p, user: e.target.value }))} /></div>
          <div className="space-y-1.5"><Label>From email</Label><Input value={smtp.from_email} onChange={(e) => setSmtp((p) => ({ ...p, from_email: e.target.value }))} /></div>
        </div>
        <div className="flex justify-end">
          <Button type="button" size="sm" onClick={() => void save("smtp", smtp)} disabled={savingKey === "smtp"} className="gap-1.5">
            <Save className="size-4" /> Save SMTP settings
          </Button>
        </div>
      </div>

      {/* Payment Gateways */}
      <div className={cn(SURFACE_CARD, "p-5 space-y-4")}>
        <div className="flex items-center gap-2">
          <Wallet className="size-4 text-primary" />
          <h3 className="text-base font-semibold text-foreground">Payment gateways (bKash &amp; SSLCommerz)</h3>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-border p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm">bKash</span>
              <Switch checked={gateways.bkash.active} onCheckedChange={(v) => setGateways((p) => ({ ...p, bkash: { ...p.bkash, active: v } }))} />
            </div>
            <div className="flex items-center gap-2 text-xs">
              <Switch checked={gateways.bkash.sandbox} onCheckedChange={(v) => setGateways((p) => ({ ...p, bkash: { ...p.bkash, sandbox: v } }))} />
              <span>Sandbox mode</span>
            </div>
            <Input value={gateways.bkash.app_key} onChange={(e) => setGateways((p) => ({ ...p, bkash: { ...p.bkash, app_key: e.target.value } }))} placeholder="App key" />
            <Input value={gateways.bkash.username} onChange={(e) => setGateways((p) => ({ ...p, bkash: { ...p.bkash, username: e.target.value } }))} placeholder="Merchant username" />
          </div>
          <div className="rounded-xl border border-border p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm">SSLCommerz</span>
              <Switch checked={gateways.sslcommerz.active} onCheckedChange={(v) => setGateways((p) => ({ ...p, sslcommerz: { ...p.sslcommerz, active: v } }))} />
            </div>
            <div className="flex items-center gap-2 text-xs">
              <Switch checked={gateways.sslcommerz.sandbox} onCheckedChange={(v) => setGateways((p) => ({ ...p, sslcommerz: { ...p.sslcommerz, sandbox: v } }))} />
              <span>Sandbox mode</span>
            </div>
            <Input value={gateways.sslcommerz.store_id} onChange={(e) => setGateways((p) => ({ ...p, sslcommerz: { ...p.sslcommerz, store_id: e.target.value } }))} placeholder="Store ID" />
          </div>
        </div>
        <div className="flex justify-end">
          <Button type="button" size="sm" onClick={() => void save("payment_gateways", gateways)} disabled={savingKey === "payment_gateways"} className="gap-1.5">
            <Save className="size-4" /> Save gateway settings
          </Button>
        </div>
      </div>
    </div>
  );
}
