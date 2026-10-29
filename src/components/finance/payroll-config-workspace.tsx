'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { createClient } from '@/lib/supabase/client';
import { STAFF_COLUMNS, STAFF_SALARY_CONFIG_COLUMNS } from '@/lib/supabase/select-columns';
import { useUserRole } from "@/lib/hooks/use-user-role";
import { PageHeader } from "@/components/layout/page-header";
import { Loader2, Plus, Trash, CheckCircle2 } from "lucide-react";
import { formatTaka } from '@/lib/finance-utils';

export interface SalaryComponentItem {
  name: string;
  amount: string;
}

export interface PayrollConfigWorkspaceProps {
  employeeType: 'teacher' | 'staff';
}

export function PayrollConfigWorkspace({ employeeType }: PayrollConfigWorkspaceProps) {
  const isTeacher = employeeType === 'teacher';
  const entityLabel = isTeacher ? 'Teacher' : 'Staff Member';
  const tableName = isTeacher ? 'staff_salary_config' : 'staff_salary_configs';

  const { role: userRole } = useUserRole();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [staffList, setStaffList] = useState<any[]>([]);
  const [selectedStaffId, setSelectedStaffId] = useState("");
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [basicSalary, setBasicSalary] = useState("0");
  const [allowances, setAllowances] = useState<SalaryComponentItem[]>([]);
  const [deductions, setDeductions] = useState<SalaryComponentItem[]>([]);

  const supabase = createClient();

  useEffect(() => {
    const fetchStaff = async () => {
      const query = isTeacher
        ? supabase.from('teachers').select('id, name, designation, phone').order('name')
        : supabase.from('staffs').select(STAFF_COLUMNS).order('name');

      const { data } = await query;
      if (data) setStaffList(data);
    };
    fetchStaff();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTeacher]);

  useEffect(() => {
    if (!selectedStaffId) return;
    const loadConfig = async () => {
      setLoadingConfig(true);
      const columns = isTeacher
        ? STAFF_SALARY_CONFIG_COLUMNS
        : 'id,staff_id,basic_salary,allowances,deductions,effective_from,is_active,created_at';

      const { data } = await supabase
        .from(tableName)
        .select(columns)
        .eq('staff_id', selectedStaffId)
        .eq('is_active', true)
        .maybeSingle();

      if (data) {
        setBasicSalary(data.basic_salary?.toString() || "0");
        setAllowances(
          data.allowances
            ? Object.entries(data.allowances).map(([k, v]) => ({ name: k, amount: String(v) }))
            : []
        );
        setDeductions(
          data.deductions
            ? Object.entries(data.deductions).map(([k, v]) => ({ name: k, amount: String(v) }))
            : []
        );
      } else {
        setBasicSalary("0");
        setAllowances([]);
        setDeductions([]);
      }
      setLoadingConfig(false);
    };
    loadConfig();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedStaffId, tableName, isTeacher]);

  const addComponent = (type: 'allowance' | 'deduction') => {
    if (type === 'allowance') setAllowances([...allowances, { name: '', amount: '0' }]);
    else setDeductions([...deductions, { name: '', amount: '0' }]);
  };

  const updateComponent = (type: 'allowance' | 'deduction', idx: number, field: 'name' | 'amount', value: string) => {
    const list = type === 'allowance' ? [...allowances] : [...deductions];
    list[idx] = { ...list[idx], [field]: value };
    if (type === 'allowance') setAllowances(list);
    else setDeductions(list);
  };

  const removeComponent = (type: 'allowance' | 'deduction', idx: number) => {
    if (type === 'allowance') setAllowances(allowances.filter((_, i) => i !== idx));
    else setDeductions(deductions.filter((_, i) => i !== idx));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStaffId) {
      toast.error(`Select a ${entityLabel.toLowerCase()} first`);
      return;
    }
    setSubmitting(true);

    const allowObj = allowances.reduce((acc: Record<string, number>, curr) => {
      if (curr.name && curr.amount) acc[curr.name] = Number(curr.amount);
      return acc;
    }, {});

    const dedObj = deductions.reduce((acc: Record<string, number>, curr) => {
      if (curr.name && curr.amount) acc[curr.name] = Number(curr.amount);
      return acc;
    }, {});

    try {
      const { data: existing } = await supabase
        .from(tableName)
        .select('id')
        .eq('staff_id', selectedStaffId)
        .maybeSingle();

      const payload = {
        basic_salary: Number(basicSalary),
        allowances: allowObj,
        deductions: dedObj,
        effective_from: new Date().toISOString().split('T')[0]
      };

      if (existing) {
        const { error } = await supabase.from(tableName).update(payload).eq('id', existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from(tableName).insert({
          staff_id: selectedStaffId,
          ...payload,
        });
        if (error) throw error;
      }
      toast.success(`${entityLabel} Salary Configuration Saved!`);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (err: any) {
      if (err?.code === '23503') {
        toast.error("Database Error: Foreign Key Constraint. Please tell your developer to run 'ALTER TABLE staff_salary_config DROP CONSTRAINT staff_salary_config_staff_id_fkey'");
      } else {
        toast.error(err?.message || "Failed to save configuration");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const gross = Number(basicSalary) + allowances.reduce((sum, a) => sum + Number(a.amount || 0), 0);
  const totalDed = deductions.reduce((sum, d) => sum + Number(d.amount || 0), 0);
  const net = gross - totalDed;

  return (
    <div className="space-y-6">
      <PageHeader
        title={isTeacher ? "Teacher Salary Configuration" : "Staff Salary Configuration"}
        subtitle={isTeacher ? "Set basic salary, allowances and deductions for teachers." : "Set basic salary, allowances and deductions for general staff members."}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-8 shadow-none border border-border rounded-lg overflow-hidden">
          <CardHeader className="bg-muted/30 border-b border-border">
            <CardTitle className="text-lg font-bold text-foreground">
              {isTeacher ? "Teacher Configuration" : "Staff Configuration"}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6">
            <form onSubmit={handleSave} className="space-y-6">
              <div className="space-y-2">
                <Label>{entityLabel}</Label>
                <Select value={selectedStaffId} onValueChange={setSelectedStaffId}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder={`Select ${entityLabel.toLowerCase()}...`} />
                  </SelectTrigger>
                  <SelectContent>
                    {staffList.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name} {s.designation || s.role ? `(${s.designation || s.role})` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {selectedStaffId && (
                <>
                  <div className="space-y-2">
                    <Label>Basic Salary (Monthly)</Label>
                    <Input
                      type="number"
                      value={basicSalary}
                      onChange={(e) => setBasicSalary(e.target.value)}
                      required
                    />
                  </div>

                  {/* Allowances */}
                  <div className="space-y-4 pt-4 border-t border-border">
                    <div className="flex justify-between items-center">
                      <Label className="text-base font-semibold">Allowances (House Rent, Medical, etc.)</Label>
                      <Button type="button" variant="outline" size="sm" onClick={() => addComponent('allowance')}>
                        <Plus className="w-4 h-4 mr-1" /> Add Allowance
                      </Button>
                    </div>

                    {allowances.map((item, idx) => (
                      <div key={idx} className="flex gap-4 items-center">
                        <Input
                          placeholder="Allowance Name (e.g. Medical)"
                          value={item.name}
                          onChange={(e) => updateComponent('allowance', idx, 'name', e.target.value)}
                        />
                        <Input
                          type="number"
                          placeholder="Amount"
                          value={item.amount}
                          onChange={(e) => updateComponent('allowance', idx, 'amount', e.target.value)}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => removeComponent('allowance', idx)}
                        >
                          <Trash className="w-4 h-4 text-destructive" />
                        </Button>
                      </div>
                    ))}
                  </div>

                  {/* Deductions */}
                  <div className="space-y-4 pt-4 border-t border-border">
                    <div className="flex justify-between items-center">
                      <Label className="text-base font-semibold">Deductions (Provident Fund, Tax, etc.)</Label>
                      <Button type="button" variant="outline" size="sm" onClick={() => addComponent('deduction')}>
                        <Plus className="w-4 h-4 mr-1" /> Add Deduction
                      </Button>
                    </div>

                    {deductions.map((item, idx) => (
                      <div key={idx} className="flex gap-4 items-center">
                        <Input
                          placeholder="Deduction Name (e.g. Tax)"
                          value={item.name}
                          onChange={(e) => updateComponent('deduction', idx, 'name', e.target.value)}
                        />
                        <Input
                          type="number"
                          placeholder="Amount"
                          value={item.amount}
                          onChange={(e) => updateComponent('deduction', idx, 'amount', e.target.value)}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => removeComponent('deduction', idx)}
                        >
                          <Trash className="w-4 h-4 text-destructive" />
                        </Button>
                      </div>
                    ))}
                  </div>

                  {['super_admin', 'admin', 'accountant'].includes(userRole || '') && (
                    <Button type="submit" disabled={submitting || loadingConfig} className="w-full">
                      {submitting || loadingConfig ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <CheckCircle2 className="w-4 h-4 mr-2" />}
                      {submitting ? "Saving..." : loadingConfig ? "Loading..." : "Save Configuration"}
                    </Button>
                  )}
                </>
              )}
            </form>
          </CardContent>
        </Card>

        {/* Live Preview */}
        <Card className="lg:col-span-4 h-fit shadow-none border border-border rounded-lg overflow-hidden">
          <CardHeader className="bg-muted/30 border-b border-border">
            <CardTitle className="text-lg font-bold text-foreground">Monthly Estimate</CardTitle>
          </CardHeader>
          <CardContent className="p-6 space-y-4">
            <div className="flex justify-between items-center text-sm">
              <span className="text-muted-foreground">Basic:</span>
              <span className="font-semibold">{formatTaka(basicSalary)}</span>
            </div>
            <div className="flex justify-between items-center text-sm text-emerald-600 dark:text-emerald-400">
              <span>Total Allowances:</span>
              <span className="font-semibold">+{formatTaka(allowances.reduce((sum, a) => sum + Number(a.amount || 0), 0))}</span>
            </div>
            <div className="flex justify-between items-center text-sm text-rose-600 dark:text-rose-400">
              <span>Total Deductions:</span>
              <span className="font-semibold">-{formatTaka(totalDed)}</span>
            </div>
            <div className="border-t border-border pt-4 flex justify-between items-center text-base font-bold text-primary">
              <span>Net Salary:</span>
              <span>{formatTaka(net)}</span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
