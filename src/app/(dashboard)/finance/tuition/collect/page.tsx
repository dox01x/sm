'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { printHtmlDirectly } from '@/lib/print-utils';
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import {
  Credenza,
  CredenzaContent,
  CredenzaHeader,
  CredenzaTitle,
  CredenzaDescription,
  CredenzaFooter,
} from "@/components/ui/credenza";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { toast } from "sonner";
import { createClient } from '@/lib/supabase/client';
import { cleanSearchQuery } from '@/lib/search-utils';
import { 
  Loader2, Search, UserCircle, CheckCircle2, Check,
  Receipt, Printer, AlertCircle as WarningCircle, RotateCcw as ClockCounterClockwise, 
  Ban, ShieldAlert, X 
} from "lucide-react";
import { formatTaka, formatFeeLabel, getMonthName, roundCurrency, isPaymentVoid } from '@/lib/finance-utils';
import { formatDhakaDate, getDhakaYearMonth } from '@/lib/date-utils';
import { matchesClassName } from '@/lib/class-normalization';
import { INSTITUTION_DEFAULTS, ROUTE_TERMINOLOGY } from '@/config/terminology';
import { sanitizeInstitutionalPhone } from '@/lib/utils';
import PrintReceipt from '@/components/finance/PrintReceipt';
import { generateTuitionReceiptHtml, ReceiptFormat } from '@/lib/finance-receipt-template';
import { generateIdempotencyKey } from '@/lib/payment/idempotency';
import {
  calculateStudentCumulativeOverdue,
  computeStudentPaymentSummary,
  isMonthlyFee,
  isPerExamFee,
  type PaymentRecord,
} from '@/lib/finance/due-calculator';
import type { Database } from '@/lib/database.types';
import type { FeeDetailItem, PaymentStatus, TuitionReceiptData } from '@/types/finance';

type FeeItem = {
  type: string;
  amount: number;
  label: string;
  selected: boolean;
};

type ClassOption = Pick<Database['public']['Tables']['classes']['Row'], 'id' | 'name'>;
type SectionOption = Pick<Database['public']['Tables']['sections']['Row'], 'id' | 'name'>;
type StudentDropdownOption = Pick<
  Database['public']['Tables']['students']['Row'],
  'id' | 'name' | 'roll' | 'student_id'
>;
type ExamOption = Pick<
  Database['public']['Tables']['exams']['Row'],
  'id' | 'name' | 'exam_type' | 'term'
>;
type TuitionPaymentRow = Database['public']['Tables']['tuition_payments']['Row'];

interface SchoolHeaderInfo {
  name: string;
  address: string;
  phone: string;
  email?: string;
  established_year?: string | number;
  logo_url?: string;
  website?: string;
  principal_name?: string;
}

interface SelectedStudentDetail {
  id: string;
  name: string;
  class_id: string;
  section_id: string | null;
  roll: string;
  student_id: string | null;
  father_name?: string | null;
  residence_type?: string | null;
  classes: { name: string } | { name: string }[] | null;
  sections: { name: string } | { name: string }[] | null;
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: 'Cash Payment',
  bank: 'Bank Transfer',
  mobile_banking: 'Mobile Banking (bKash / Nagad)',
};

function resolveTuitionFeeRate(
  feeItems: FeeItem[],
  studentDetail?: SelectedStudentDetail | null
): number {
  const exactTuition = feeItems.find(
    (f) => f.type.toLowerCase().trim() === 'tuition'
  );
  if (exactTuition) return Number(exactTuition.amount) || 0;

  const partialTuition = feeItems.find((f) =>
    f.type.toLowerCase().trim().includes('tuition')
  );
  if (partialTuition) return Number(partialTuition.amount) || 0;

  const nonHostelMonthly = feeItems.find((f) => {
    const normalized = f.type.toLowerCase().trim();
    return isMonthlyFee(normalized) && normalized !== 'hostel' && normalized !== 'boarding';
  });
  if (nonHostelMonthly) return Number(nonHostelMonthly.amount) || 0;

  if (studentDetail?.residence_type === 'residential') {
    const residentialMonthly = feeItems.find((f) => isMonthlyFee(f.type));
    if (residentialMonthly) return Number(residentialMonthly.amount) || 0;
  }

  return 0;
}

interface CollectPaymentApiResponse {
  success?: boolean;
  error?: string;
  data?: {
    receipt_number: string;
    fee_type: string;
    amount_due: number;
    discount: number;
    fine: number;
    amount_paid: number;
    payment_date?: string;
    status?: PaymentStatus;
    collected_by?: string;
  };
}

function getJoinedName(rel: { name: string } | { name: string }[] | null | undefined): string {
  if (!rel) return '';
  return Array.isArray(rel) ? (rel[0]?.name ?? '') : (rel.name ?? '');
}

function parseFeeDetails(raw: unknown): FeeDetailItem[] | undefined {
  return Array.isArray(raw) ? (raw as FeeDetailItem[]) : undefined;
}

function toPaymentRecord(row: TuitionPaymentRow): PaymentRecord {
  return {
    id: row.id,
    student_id: row.student_id ?? undefined,
    year: row.year,
    month: row.month,
    fee_type: row.fee_type,
    payment_date: row.payment_date,
    amount_due: row.amount_due,
    amount_paid: row.amount_paid,
    fine: row.fine,
    discount: row.discount,
    status: row.status,
    note: row.note,
    void_reason: row.void_reason,
    fee_details: parseFeeDetails(row.fee_details) ?? null,
  };
}

function sortStudentsByRoll(list: StudentDropdownOption[]): StudentDropdownOption[] {
  return [...list].sort((a, b) => {
    const na = parseInt(a.roll, 10);
    const nb = parseInt(b.roll, 10);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
    return (a.roll || '').localeCompare(b.roll || '');
  });
}

export default function CollectTuitionPage() {
  const supabase = useMemo(() => createClient(), []);

  // Search
  const [searchId, setSearchId] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchMatches, setSearchMatches] = useState<SelectedStudentDetail[]>([]);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Student
  const [student, setStudent] = useState<SelectedStudentDetail | null>(null);

  // Class/Section/Student dropdown
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [sections, setSections] = useState<SectionOption[]>([]);
  const [selectedSectionId, setSelectedSectionId] = useState('');
  const [studentsList, setStudentsList] = useState<StudentDropdownOption[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState('');

  // Billing
  const dhakaNow = useMemo(() => getDhakaYearMonth(), []);
  const currentYear = dhakaNow.year;
  const currentMonth = dhakaNow.month;
  const [fees, setFees] = useState<FeeItem[]>([]);
  const [paymentYear, setPaymentYear] = useState(currentYear.toString());
  const [paymentMonths, setPaymentMonths] = useState<string[]>([currentMonth.toString()]);
  const [discount, setDiscount] = useState('');
  const [amountPaidStr, setAmountPaidStr] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [note, setNote] = useState('');
  const [lateFineStr, setLateFineStr] = useState('');

  // Smart states
  const [pastPayments, setPastPayments] = useState<TuitionPaymentRow[]>([]);
  const [paidMonths, setPaidMonths] = useState<number[]>([]);
  const [partiallyPaidMonths, setPartiallyPaidMonths] = useState<Record<number, { paid: number; scheduled: number }>>({});
  const [paidYearlyFees, setPaidYearlyFees] = useState<string[]>([]);
  const [paidExamFees, setPaidExamFees] = useState<string[]>([]);
  const [totalArrears, setTotalArrears] = useState(0);
  const [arrearsToPayStr, setArrearsToPayStr] = useState('');
  const arrearsManualRef = useRef(false);

  // Exam selection for per-exam fees
  const [examList, setExamList] = useState<ExamOption[]>([]);
  const [selectedExamForFee, setSelectedExamForFee] = useState<Record<string, string[]>>({});

  // Submit & Print
  const [submitting, setSubmitting] = useState(false);
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [lastReceipt, setLastReceipt] = useState<TuitionReceiptData | null>(null);
  const [lastPrintedReceipt, setLastPrintedReceipt] = useState<TuitionReceiptData | null>(null);
  const [receiptMode, setReceiptMode] = useState<'new' | 'historical'>('new');
  const [showReceipt, setShowReceipt] = useState(false);
  const [receiptFormat, setReceiptFormat] = useState<ReceiptFormat>('standard');
  const [schoolInfo, setSchoolInfo] = useState<SchoolHeaderInfo | null>(null);
  const [initDone, setInitDone] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [usingDefaultFees, setUsingDefaultFees] = useState(false);
  const [studentFilter, setStudentFilter] = useState('');
  const didAutoLoadRef = useRef(false);

  // Voiding Dialog State
  const [voidDialogOpen, setVoidDialogOpen] = useState(false);
  const [paymentToVoid, setPaymentToVoid] = useState<TuitionPaymentRow | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voiding, setVoiding] = useState(false);

  const resetBilling = useCallback(() => {
    setStudent(null);
    setFees([]);
    setUsingDefaultFees(false);
    setDiscount('');
    setAmountPaidStr('');
    setArrearsToPayStr('');
    arrearsManualRef.current = false;
    setPastPayments([]);
    setNote('');
    setLateFineStr('');
    setSelectedExamForFee({});
    setLastReceipt(null);
    setShowReceipt(false);
  }, []);

  // ──────────────────────── Init ────────────────────────
  const runInit = useCallback(async (isCancelled?: () => boolean) => {
    setInitError(null);
    try {
      const [classRes, schoolRes, examRes] = await Promise.all([
        supabase.from('classes').select('id, name').order('numeric_value', { ascending: true }),
        supabase.from('school_info').select('name, address, phone, email, established_year, logo_url, website, principal_name').limit(1).maybeSingle(),
        supabase.from('exams').select('id, name, exam_type, term').order('term').order('exam_type')
      ]);
      if (isCancelled?.()) return;

      const errs: string[] = [];
      if (classRes.error) errs.push(classRes.error.message);
      if (schoolRes.error) errs.push(schoolRes.error.message);
      if (examRes.error) errs.push(examRes.error.message);

      if (errs.length > 0) {
        const msg = errs[0] || 'Failed to load initial setup data';
        setInitError(msg);
        toast.error(msg);
      }

      if (classRes.data) setClasses(classRes.data);
      if (schoolRes.data) {
        setSchoolInfo({
          name: schoolRes.data.name || INSTITUTION_DEFAULTS.name,
          address: schoolRes.data.address || INSTITUTION_DEFAULTS.address,
          phone: sanitizeInstitutionalPhone(schoolRes.data.phone),
          email: schoolRes.data.email || undefined,
          established_year: schoolRes.data.established_year || undefined,
          logo_url: schoolRes.data.logo_url || undefined,
          website: schoolRes.data.website || undefined,
          principal_name: schoolRes.data.principal_name || undefined,
        });
      }
      if (examRes.data) setExamList(examRes.data);
    } catch (err: unknown) {
      if (isCancelled?.()) return;
      const msg = err instanceof Error ? err.message : 'Failed to load initial setup data';
      setInitError(msg);
      toast.error(msg);
    } finally {
      if (!isCancelled?.()) {
        setInitDone(true);
      }
    }
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;
    void runInit(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [runInit]);

  const tuitionFeeRate = useMemo(
    () => resolveTuitionFeeRate(fees, student),
    [fees, student]
  );

  // ──────────────────────── Compute paid months & arrears ────────────────────────
  useEffect(() => {
    const yr = parseInt(paymentYear, 10);
    const summary = computeStudentPaymentSummary(
      pastPayments.map(toPaymentRecord),
      tuitionFeeRate,
      yr
    );

    setPaidMonths(summary.paidMonths);
    setPartiallyPaidMonths(summary.partiallyPaidMonths);
    setPaidYearlyFees(summary.paidYearlyFees);
    setPaidExamFees(summary.paidExamFees);
    setTotalArrears(summary.totalArrears);
    if (!arrearsManualRef.current) {
      setArrearsToPayStr(summary.totalArrears > 0 ? summary.totalArrears.toString() : '');
    }
  }, [pastPayments, paymentYear, tuitionFeeRate]);

  // ──────────────────────── Remove fully paid months from selected ────────────────────────
  useEffect(() => {
    setPaymentMonths(prev => {
      const cleaned = prev.filter(m => !paidMonths.includes(parseInt(m, 10)));
      if (cleaned.length === 0) {
        for (let i = 1; i <= 12; i++) {
          if (!paidMonths.includes(i)) return [i.toString()];
        }
        return [];
      }
      return cleaned;
    });
  }, [paidMonths]);

  // ──────────────────────── Load student data ────────────────────────
  const selectStudentDetail = useCallback(async (
    studentDetail: SelectedStudentDetail,
    syncDropdowns: boolean
  ) => {
    setSearchMatches([]);
    resetBilling();
    setStudent(studentDetail);

    const className = getJoinedName(studentDetail.classes);

    const syncDropdownsPromise = syncDropdowns && studentDetail.class_id
      ? (async () => {
          setSelectedClassId(studentDetail.class_id);
          setStudentFilter('');

          const [secRes, stuRes] = await Promise.all([
            supabase.from('sections').select('id, name').eq('class_id', studentDetail.class_id),
            (() => {
              let q = supabase
                .from('students')
                .select('id, name, roll, student_id')
                .eq('class_id', studentDetail.class_id);
              if (studentDetail.section_id) {
                q = q.eq('section_id', studentDetail.section_id);
              }
              return q.order('roll');
            })(),
          ]);

          const loadedSections = secRes.data || [];
          setSections(loadedSections);
          if (studentDetail.section_id) {
            setSelectedSectionId(studentDetail.section_id);
          } else {
            setSelectedSectionId(loadedSections.length === 0 ? 'none' : 'all');
          }

          const loadedStudents = stuRes.data || [];
          const hasCurrent = loadedStudents.some((s) => s.id === studentDetail.id);
          const mergedList = hasCurrent
            ? loadedStudents
            : [
                ...loadedStudents,
                {
                  id: studentDetail.id,
                  name: studentDetail.name,
                  roll: studentDetail.roll,
                  student_id: studentDetail.student_id,
                },
              ];
          setStudentsList(sortStudentsByRoll(mergedList));
          setSelectedStudentId(studentDetail.id);
        })()
      : Promise.resolve();

    const feePromise = className
      ? supabase
          .from('fee_structure')
          .select('class_name, fee_type, amount, description')
          .eq('academic_year', paymentYear.toString())
          .eq('is_active', true)
      : Promise.resolve({ data: null, error: null });

    const pastPromise = supabase
      .from('tuition_payments')
      .select('*')
      .eq('student_id', studentDetail.id)
      .order('payment_date', { ascending: false });

    const [, feeRes, pastRes] = await Promise.all([
      syncDropdownsPromise,
      feePromise,
      pastPromise,
    ]);

    if (className) {
      if (feeRes.error) {
        toast.error(feeRes.error.message || "Failed to load class fee structure");
      }

      const allStructs = feeRes.data || [];
      const exactStructs = allStructs.filter(
        (s) => s.class_name.trim().toLowerCase() === className.trim().toLowerCase()
      );
      const structs =
        exactStructs.length > 0
          ? exactStructs
          : allStructs.filter((s) => matchesClassName(s.class_name, className));

      if (structs.length > 0) {
        const sortedStructs = [...structs].sort((a, b) => {
          const aType = a.fee_type.toLowerCase().trim();
          const bType = b.fee_type.toLowerCase().trim();
          const aRank = aType === 'tuition' ? 0 : aType.includes('tuition') ? 1 : isMonthlyFee(aType) ? 2 : 3;
          const bRank = bType === 'tuition' ? 0 : bType.includes('tuition') ? 1 : isMonthlyFee(bType) ? 2 : 3;
          return aRank - bRank;
        });
        setUsingDefaultFees(false);
        setFees(sortedStructs.map((s) => ({
          type: s.fee_type,
          amount: Number(s.amount),
          label: formatFeeLabel(s.fee_type, s.description),
          selected: s.fee_type.toLowerCase().trim() === 'tuition'
        })));
      } else {
        setUsingDefaultFees(true);
        setFees([
          { type: 'tuition', amount: 1000, label: 'Tuition Fee', selected: true },
          { type: 'exam', amount: 500, label: 'Exam Fee', selected: false },
          { type: 'sports', amount: 200, label: 'Sports Fee', selected: false },
        ]);
      }
    } else {
      setUsingDefaultFees(true);
      setFees([
        { type: 'tuition', amount: 1000, label: 'Tuition Fee', selected: true },
        { type: 'exam', amount: 500, label: 'Exam Fee', selected: false },
        { type: 'sports', amount: 200, label: 'Sports Fee', selected: false },
      ]);
    }

    if (pastRes.error) {
      toast.error(pastRes.error.message || "Failed to load past payment history");
    }

    setPastPayments(pastRes.data || []);
  }, [supabase, paymentYear, resetBilling]);

  const loadStudentData = useCallback(async (
    queryVal: string,
    isUUID: boolean,
    syncDropdowns = true
  ) => {
    const trimmed = queryVal.trim();
    if (!trimmed) return;
    setSearching(true);
    setSearchMatches([]);

    try {
      let query = supabase
        .from('students')
        .select('id, name, student_id, roll, father_name, class_id, section_id, residence_type, classes(name), sections(name)');

      if (isUUID || (trimmed.length > 20 && trimmed.includes('-'))) {
        query = query.eq('id', trimmed).limit(1);
      } else {
        const safeVal = cleanSearchQuery(trimmed);
        if (!safeVal) {
          toast.error("Enter a valid student ID, roll number, or name");
          return;
        }
        const safeLike = safeVal.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
        if (/^\d+$/.test(safeVal)) {
          query = query.or(`roll.eq."${safeVal}",name.ilike."%${safeLike}%",student_id.eq."${safeVal}"`);
        } else {
          query = query.or(`student_id.ilike."${safeLike}",name.ilike."%${safeLike}%",roll.eq."${safeVal}"`);
        }
        query = query.order('roll', { ascending: true }).limit(10);
      }

      const { data, error } = await query;

      if (error) {
        toast.error(error.message || "Failed to load student data");
        return;
      }

      const matches = (data || []) as SelectedStudentDetail[];

      if (matches.length === 0) {
        toast.error("Student not found");
        return;
      }

      const normalizedVal = trimmed.toLowerCase();
      const exactStudentIdMatch = !isUUID
        ? matches.find((m) => (m.student_id || '').trim().toLowerCase() === normalizedVal)
        : undefined;

      if (matches.length === 1 || exactStudentIdMatch) {
        await selectStudentDetail(exactStudentIdMatch ?? matches[0], syncDropdowns);
      } else {
        setSearchMatches(matches);
      }
    } catch (err: unknown) {
      console.error('Student load error:', err);
      toast.error(err instanceof Error ? err.message : "Error loading student data");
    } finally {
      setSearching(false);
    }
  }, [supabase, selectStudentDetail]);

  const handlePickSearchMatch = async (match: SelectedStudentDetail) => {
    setSearching(true);
    try {
      await selectStudentDetail(match, true);
    } catch (err: unknown) {
      console.error('Student selection error:', err);
      toast.error(err instanceof Error ? err.message : "Error loading student data");
    } finally {
      setSearching(false);
    }
  };

  // ──────────────────────── Auto-load from URL (after init completes) ────────────────────────
  useEffect(() => {
    if (!initDone || didAutoLoadRef.current || typeof window === 'undefined') return;
    didAutoLoadRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const sid = params.get('student_id');
    if (sid) {
      setSearchId(sid);
      void loadStudentData(sid, true);
      window.history.replaceState({}, '', '/finance/tuition/collect');
    }
  }, [initDone, loadStudentData]);

  // Reload class fee structure whenever paymentYear changes for an already-selected student
  const studentClassName = student ? getJoinedName(student.classes) : '';
  useEffect(() => {
    const clsName = studentClassName;
    if (!student?.id || !clsName || !/^\d{4}$/.test(paymentYear)) return;
    let cancelled = false;
    (async () => {
      const { data: allStructs, error } = await supabase
        .from('fee_structure')
        .select('class_name, fee_type, amount, description')
        .eq('academic_year', paymentYear)
        .eq('is_active', true);
      if (cancelled || error || !allStructs) return;
      const exactStructs = allStructs.filter(
        (s) => s.class_name.trim().toLowerCase() === clsName.trim().toLowerCase()
      );
      const structs =
        exactStructs.length > 0
          ? exactStructs
          : allStructs.filter((s) => matchesClassName(s.class_name, clsName));
      if (structs.length > 0) {
        const sortedStructs = [...structs].sort((a, b) => {
          const aType = a.fee_type.toLowerCase().trim();
          const bType = b.fee_type.toLowerCase().trim();
          const aRank = aType === 'tuition' ? 0 : aType.includes('tuition') ? 1 : isMonthlyFee(aType) ? 2 : 3;
          const bRank = bType === 'tuition' ? 0 : bType.includes('tuition') ? 1 : isMonthlyFee(bType) ? 2 : 3;
          return aRank - bRank;
        });
        setUsingDefaultFees(false);
        setFees(sortedStructs.map((s) => ({
          type: s.fee_type,
          amount: Number(s.amount),
          label: formatFeeLabel(s.fee_type, s.description),
          selected: s.fee_type.toLowerCase().trim() === 'tuition',
        })));
      } else {
        setUsingDefaultFees(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [student?.id, studentClassName, paymentYear, supabase]);

  // ──────────────────────── Class/Section handlers ────────────────────────
  const handleClassChange = async (classId: string) => {
    setSelectedClassId(classId);
    setSelectedSectionId('');
    setSelectedStudentId('');
    setStudentsList([]);
    setSearchMatches([]);
    resetBilling();

    const [secRes, stuRes] = await Promise.all([
      supabase.from('sections').select('id, name').eq('class_id', classId),
      supabase.from('students').select('id, name, roll, student_id').eq('class_id', classId).order('roll')
    ]);
    if (secRes.error) toast.error(secRes.error.message || 'Failed to load sections');
    if (stuRes.error) toast.error(stuRes.error.message || 'Failed to load students');
    if (secRes.data) setSections(secRes.data);
    if (stuRes.data) setStudentsList(sortStudentsByRoll(stuRes.data));
  };

  const handleSectionChange = async (sectionId: string) => {
    setSelectedSectionId(sectionId);
    setSelectedStudentId('');
    setSearchMatches([]);
    resetBilling();

    let query = supabase.from('students').select('id, name, roll, student_id').eq('class_id', selectedClassId);
    if (sectionId !== 'all') {
      if (sectionId === 'none') query = query.is('section_id', null);
      else query = query.eq('section_id', sectionId);
    }
    const { data, error } = await query.order('roll');
    if (error) toast.error(error.message || 'Failed to load students');
    if (data) setStudentsList(sortStudentsByRoll(data));
  };

  const handleStudentDropdownChange = (studentId: string) => {
    setSelectedStudentId(studentId);
    void loadStudentData(studentId, true, false);
  };

  const handleSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!searchId.trim()) return;
    void loadStudentData(searchId, false, true);
  };

  // ──────────────────────── Calculations ────────────────────────
  const activeFees = fees.filter(f => {
    if (!f.selected) return false;
    const fType = f.type.toLowerCase().trim();
    if (isPerExamFee(fType)) return true;
    if (!isMonthlyFee(fType) && paidYearlyFees.includes(fType)) return false;
    return true;
  });

  const activeMonths = paymentMonths.filter(m => !paidMonths.includes(parseInt(m, 10)));

  const totalDue = activeFees.reduce((sum, f) => {
    let multiplier = 1;
    if (isMonthlyFee(f.type)) {
      multiplier = activeMonths.length;
    } else if (isPerExamFee(f.type)) {
      multiplier = Math.max(1, (selectedExamForFee[f.type] || []).length);
    }
    return roundCurrency(sum + (Number(f.amount) * multiplier));
  }, 0);

  const numDiscount = roundCurrency(Number(discount) || 0);
  const arrearsToPayNum = roundCurrency(Number(arrearsToPayStr) || 0);
  const numFine = roundCurrency(Number(lateFineStr) || 0);
  const netPayable = roundCurrency(Math.max(0, totalDue + arrearsToPayNum + numFine - numDiscount));
  const actualPaid = amountPaidStr === '' ? netPayable : roundCurrency(Math.max(0, Number(amountPaidStr)));
  const remainingDue = roundCurrency(Math.max(0, netPayable - actualPaid));

  const cumulativeUnpaidSummary = useMemo(() => {
    if (!student) return null;
    const yr = parseInt(paymentYear, 10);
    const { year: dhakaYear, month: dhakaMonth } = getDhakaYearMonth();
    if (yr > dhakaYear) return null;
    const maxMonth = yr < dhakaYear ? 12 : dhakaMonth;
    return calculateStudentCumulativeOverdue({
      student: { id: student.id, name: student.name, roll: student.roll, phone: null },
      className: getJoinedName(student.classes) || '',
      maxMonth,
      year: yr,
      scheduledFee: tuitionFeeRate,
      payments: pastPayments.map(toPaymentRecord),
    });
  }, [student, paymentYear, tuitionFeeRate, pastPayments]);

  const toggleFee = (idx: number) => {
    const newFees = [...fees];
    newFees[idx] = { ...newFees[idx], selected: !newFees[idx].selected };
    setFees(newFees);
  };

  const handleAmountChange = (idx: number, val: string) => {
    const newFees = [...fees];
    newFees[idx] = { ...newFees[idx], amount: roundCurrency(Number(val)) };
    setFees(newFees);
  };

  // ──────────────────────── View Past Receipt ────────────────────────
  const handleViewReceipt = (p: TuitionPaymentRow) => {
    const isVoid = isPaymentVoid(p);
    const statusValue: PaymentStatus = isVoid
      ? 'void'
      : p.status === 'refunded'
        ? 'refunded'
        : 'completed';

    const receiptData: TuitionReceiptData = {
      school: schoolInfo || {
        name: INSTITUTION_DEFAULTS.name,
        address: INSTITUTION_DEFAULTS.address,
        phone: '',
      },
      receipt_number: p.receipt_number,
      student: {
        name: student?.name || p.student_name || 'Student',
        class_name: getJoinedName(student?.classes) || p.class_name || 'N/A',
        section: getJoinedName(student?.sections) || p.section || '',
        roll: student?.roll || student?.student_id || p.roll || ''
      },
      fee_type: p.fee_type,
      fee_details: parseFeeDetails(p.fee_details),
      month_name: p.month ? getMonthName(p.month) : undefined,
      year: p.year,
      amount_due: Number(p.amount_due),
      discount: Number(p.discount || 0),
      fine: Number(p.fine || 0),
      amount_paid: Number(p.amount_paid),
      payment_method: p.payment_method || 'cash',
      payment_date: p.payment_date || '',
      collected_by: p.collected_by || '',
      status: statusValue,
      note: p.note || undefined,
      is_computer_generated: true,
    };

    setLastReceipt(receiptData);
    setReceiptMode('historical');
    setShowReceipt(true);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // ──────────────────────── Submit Payment ────────────────────────
  const validateBeforeSubmit = (): boolean => {
    if (!student) {
      toast.error("Please search and select a student first");
      return false;
    }
    if (activeFees.length === 0 && arrearsToPayNum === 0) {
      toast.error("Select at least one fee or enter an arrears amount");
      return false;
    }
    if (actualPaid <= 0) {
      toast.error("Payment amount must be greater than 0");
      return false;
    }
    for (const f of activeFees) {
      if (isPerExamFee(f.type)) {
        const selected = selectedExamForFee[f.type] || [];
        if (selected.length === 0) {
          toast.error(`Please select at least one exam for "${f.label}"`);
          return false;
        }
      }
    }
    return true;
  };

  const handleRequestConfirm = () => {
    if (submitting) return;
    if (!validateBeforeSubmit()) return;
    setConfirmDialogOpen(true);
  };

  const handleSubmit = async () => {
    if (submitting) return; // double-click lock
    if (!validateBeforeSubmit() || !student) {
      setConfirmDialogOpen(false);
      return;
    }

    setSubmitting(true);
    try {
      const feeDetails: FeeDetailItem[] = [];

      activeFees.forEach(f => {
        if (isMonthlyFee(f.type)) {
          activeMonths.forEach(m => {
            feeDetails.push({ type: f.type, amount: Number(f.amount), month: parseInt(m, 10), year: parseInt(paymentYear, 10) });
          });
        } else if (isPerExamFee(f.type)) {
          const selected = selectedExamForFee[f.type] || [];
          selected.forEach(examId => {
            const exam = examList.find(e => e.id === examId);
            feeDetails.push({ type: f.type, amount: Number(f.amount), year: parseInt(paymentYear, 10), exam_name: exam?.name || '' });
          });
        } else {
          feeDetails.push({ type: f.type, amount: Number(f.amount), year: parseInt(paymentYear, 10) });
        }
      });

      if (arrearsToPayNum > 0) {
        feeDetails.push({ type: 'arrears', amount: arrearsToPayNum, year: parseInt(paymentYear, 10) });
      }

      const studentClassName = getJoinedName(student.classes) || 'N/A';
      const studentSectionName = getJoinedName(student.sections) || '';

      const payload = {
        student_id: student.id,
        class_name: studentClassName,
        section: studentSectionName,
        fee_details: feeDetails,
        year: parseInt(paymentYear, 10),
        amount_paid: actualPaid,
        discount: numDiscount,
        fine: numFine,
        payment_method: paymentMethod,
        note: note
      };

      const idempKey = generateIdempotencyKey('tuition_collect');

      const res = await fetch('/api/finance/tuition/collect', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempKey
        },
        body: JSON.stringify(payload)
      });
      let result: CollectPaymentApiResponse = {};
      try {
        result = (await res.json()) as CollectPaymentApiResponse;
      } catch {
        result = { success: false, error: `Server returned status ${res.status}` };
      }

      if (res.ok && result.success && result.data) {
        toast.success("Payment completed successfully.");

        const receiptData: TuitionReceiptData = {
          school: schoolInfo || {
            name: INSTITUTION_DEFAULTS.name,
            address: INSTITUTION_DEFAULTS.address,
            phone: '',
          },
          receipt_number: result.data.receipt_number,
          student: {
            name: student.name,
            class_name: studentClassName,
            section: studentSectionName,
            roll: student.roll || student.student_id || ''
          },
          fee_type: result.data.fee_type,
          fee_details: feeDetails,
          month_name: activeMonths.length > 0 ? getMonthName(parseInt(activeMonths[0], 10)) : undefined,
          year: parseInt(paymentYear, 10),
          amount_due: Number(result.data.amount_due),
          discount: Number(result.data.discount || 0),
          fine: Number(result.data.fine || 0),
          amount_paid: Number(result.data.amount_paid),
          payment_method: paymentMethod,
          payment_date: result.data.payment_date || new Date().toISOString(),
          collected_by: result.data.collected_by || '',
          status: result.data.status || 'completed',
          note: note || undefined,
          is_computer_generated: true,
        };

        setConfirmDialogOpen(false);
        setLastReceipt(receiptData);
        setLastPrintedReceipt(receiptData);
        setReceiptMode('new');
        setShowReceipt(true);

        // Reload past payments in the background without closing the receipt
        const { data: updatedPast, error: refreshError } = await supabase
          .from('tuition_payments')
          .select('*')
          .eq('student_id', student.id)
          .order('payment_date', { ascending: false });

        if (refreshError) {
          toast.warning(
            refreshError.message
              ? `Payment recorded, but failed to refresh payment history (${refreshError.message})`
              : 'Payment recorded, but failed to refresh payment history'
          );
        } else if (updatedPast) {
          setPastPayments(updatedPast);
        }
      } else {
        setConfirmDialogOpen(false);
        toast.error(result.error || `Payment failed (${res.status})`);
      }
    } catch (err: unknown) {
      console.error('Submission error:', err);
      setConfirmDialogOpen(false);
      toast.error(err instanceof Error ? err.message : "Network or server error. Please verify payment history and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  // ──────────────────────── Void Payment Action ────────────────────────
  const handleOpenVoidDialog = (payment: TuitionPaymentRow) => {
    setPaymentToVoid(payment);
    setVoidReason('');
    setVoidDialogOpen(true);
  };

  const handleConfirmVoid = async () => {
    if (!paymentToVoid || !voidReason.trim() || voidReason.trim().length < 3) {
      toast.error("Please enter a valid reason for voiding (min 3 characters)");
      return;
    }

    setVoiding(true);
    try {
      const res = await fetch('/api/finance/tuition/void', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payment_id: paymentToVoid.id,
          reason: voidReason.trim()
        })
      });
      let result: { success?: boolean; message?: string; error?: string } = {};
      try {
        result = (await res.json()) as { success?: boolean; message?: string; error?: string };
      } catch {
        result = { success: false, error: `Server returned status ${res.status}` };
      }

      if (res.ok && result.success) {
        toast.success(result.message || "Payment voided successfully");
        setVoidDialogOpen(false);
        setPaymentToVoid(null);

        // Reload past payments so voided status immediately updates without resetting the form
        if (student) {
          const { data: updatedPast, error: refreshError } = await supabase
            .from('tuition_payments')
            .select('*')
            .eq('student_id', student.id)
            .order('payment_date', { ascending: false });

          if (refreshError) {
            toast.warning(
              refreshError.message
                ? `Payment voided, but failed to refresh payment history (${refreshError.message})`
                : 'Payment voided, but failed to refresh payment history'
            );
          } else if (updatedPast) {
            setPastPayments(updatedPast);
          }
        }
      } else {
        toast.error(result.error || "Failed to void payment");
      }
    } catch (err: unknown) {
      console.error('Void error:', err);
      toast.error(err instanceof Error ? err.message : "Error voiding payment");
    } finally {
      setVoiding(false);
    }
  };

  const handlePrint = () => {
    if (!lastReceipt) return;
    setLastPrintedReceipt(lastReceipt);
    const html = generateTuitionReceiptHtml(lastReceipt, {
      format: receiptFormat,
      school: lastReceipt.school || schoolInfo || undefined
    });
    printHtmlDirectly(html);
  };

  const handleReprintLastReceipt = () => {
    if (!lastPrintedReceipt) return;
    const html = generateTuitionReceiptHtml(lastPrintedReceipt, {
      format: receiptFormat,
      school: lastPrintedReceipt.school || schoolInfo || undefined
    });
    printHtmlDirectly(html);
  };

  const handleBackToForm = () => {
    setShowReceipt(false);
    if (receiptMode === 'new') {
      setDiscount('');
      setAmountPaidStr('');
      setNote('');
      setLateFineStr('');
      setSelectedExamForFee({});
      arrearsManualRef.current = false;
    }
  };

  const handleNewCollection = () => {
    setShowReceipt(false);
    setLastReceipt(null);
    setSearchId('');
    setSelectedStudentId('');
    setSearchMatches([]);
    resetBilling();
  };

  // ═══════════════════════ RECEIPT VIEW ═══════════════════════
  if (showReceipt && lastReceipt) {
    const isVoidOrRefunded = lastReceipt.status === 'void' || lastReceipt.status === 'refunded';
    return (
      <div className="space-y-6 max-w-4xl mx-auto pb-12">
        {/* Top Control Bar */}
        <div className="bg-card border border-border rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-[var(--shadow-card)]">
          <div className="flex items-center gap-3">
            <div className={`w-9 h-9 rounded-md flex items-center justify-center font-semibold ${isVoidOrRefunded ? 'bg-[var(--danger-bg)] text-[var(--danger-text)]' : 'bg-[var(--success-bg)] text-[var(--success-text)]'}`}>
              {isVoidOrRefunded ? <Ban size={18} strokeWidth={2} /> : <CheckCircle2 size={18} strokeWidth={2} />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="gw-display text-[24px] sm:text-[28px] leading-[1.12] text-foreground">Receipt #{lastReceipt.receipt_number}</h1>
                {isVoidOrRefunded && (
                  <Badge variant="outline" className="bg-[var(--danger-bg)] text-[var(--danger-text)] border-[var(--danger-border)] text-[13px]">
                    {lastReceipt.status}
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground font-mono">
                {lastReceipt.student?.name} • Class: {lastReceipt.student?.class_name} • Amount: {formatTaka(lastReceipt.amount_paid)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Format Selector */}
            <div className="flex items-center bg-surface-sunken p-1 rounded-md text-xs">
              <button
                type="button"
                onClick={() => setReceiptFormat('standard')}
                className={`px-3 py-1.5 rounded font-semibold transition-all ${
                  receiptFormat === 'standard'
                    ? 'bg-background text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Standard A4
              </button>
              <button
                type="button"
                onClick={() => setReceiptFormat('dual')}
                className={`px-3 py-1.5 rounded font-semibold transition-all ${
                  receiptFormat === 'dual'
                    ? 'bg-background text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Dual Copy
              </button>
              <button
                type="button"
                onClick={() => setReceiptFormat('pos')}
                className={`px-3 py-1.5 rounded font-semibold transition-all ${
                  receiptFormat === 'pos'
                    ? 'bg-background text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                POS Slip
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
              <Button type="button" variant="outline" className="flex-auto sm:flex-none min-w-fit border-border bg-background hover:bg-surface-hover text-foreground" onClick={handleBackToForm}>
                Back to Form
              </Button>
              <Button type="button" variant="outline" className="flex-auto sm:flex-none min-w-fit border-border bg-background hover:bg-surface-hover text-foreground" onClick={handleNewCollection}>
                New Collection
              </Button>
              <Button type="button" className="flex-auto sm:flex-none min-w-fit bg-primary text-primary-foreground hover:bg-primary-hover shadow-none px-5" onClick={handlePrint}>
                <Printer size={16} strokeWidth={2} className="mr-2" /> Print Receipt
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="flex-auto sm:flex-none min-w-fit shadow-none px-4"
                onClick={() => {
                  handlePrint();
                  handleNewCollection();
                }}
              >
                <Printer size={15} strokeWidth={2} className="mr-2" /> Print &amp; Collect Next
              </Button>
            </div>
          </div>
        </div>

        {/* Receipt Document Preview */}
        <div className="bg-surface-sunken p-4 sm:p-8 rounded-lg flex justify-center">
          <PrintReceipt
            data={lastReceipt}
            format={receiptFormat}
            className="w-full max-w-3xl"
          />
        </div>
      </div>
    );
  }

  // ═══════════════════════ MAIN FORM ═══════════════════════
  const hasMonthlyFeeSelected = activeFees.some((f) => isMonthlyFee(f.type));
  const selectedFeeItemCount = activeFees.length + (arrearsToPayNum > 0 ? 1 : 0);
  const selectedMonthNamesSummary = activeMonths
    .map((m) => new Date(2000, parseInt(m, 10) - 1).toLocaleString('en-US', { month: 'short' }))
    .join(', ');

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Receipt}
        title={ROUTE_TERMINOLOGY['/finance/tuition/collect'].title}
        actions={
          lastPrintedReceipt ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleReprintLastReceipt}
              className="gap-1.5 font-semibold"
            >
              <Printer size={14} strokeWidth={2} aria-hidden="true" />
              Reprint Last Receipt (#{lastPrintedReceipt.receipt_number})
            </Button>
          ) : undefined
        }
      />

      {initError && (
        <div className="rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] p-3.5 flex items-center justify-between gap-3 text-xs text-[var(--danger-text)]">
          <div className="flex items-center gap-2">
            <WarningCircle className="h-4 w-4 shrink-0" />
            <span>Failed to load classes or institution setup: {initError}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void runInit()}
            className="h-7 shrink-0"
          >
            Retry
          </Button>
        </div>
      )}

      {/* ─── Search Bar ─── */}
      <div className="bg-card rounded-xl border border-border p-5 space-y-4">
        <div className="flex flex-wrap gap-3 items-end">
          <div className="flex-1 min-w-[140px]">
            <Label htmlFor="collect-class-select" className="block text-[13px] text-text-muted font-semibold mb-1.5 px-0.5">
              Class
            </Label>
            <Select value={selectedClassId} onValueChange={(v) => void handleClassChange(v)}>
              <SelectTrigger id="collect-class-select" aria-label="Select Class" className="w-full text-sm">
                <SelectValue placeholder="Select Class" />
              </SelectTrigger>
              <SelectContent>
                {classes.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="flex-1 min-w-[140px]">
            <Label htmlFor="collect-section-select" className="block text-[13px] text-text-muted font-semibold mb-1.5 px-0.5">
              Section
            </Label>
            <Select value={selectedSectionId} onValueChange={(v) => void handleSectionChange(v)} disabled={!selectedClassId}>
              <SelectTrigger id="collect-section-select" aria-label="Select Section" className="w-full text-sm">
                <SelectValue placeholder="Select Section" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Sections</SelectItem>
                {sections.length === 0
                  ? <SelectItem value="none">No Sections</SelectItem>
                  : sections.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)
                }
              </SelectContent>
            </Select>
          </div>
          <div className="flex-[1.5] min-w-[230px]">
            <div className="flex items-center justify-between mb-1.5 px-0.5">
              <Label htmlFor="collect-student-select" className="text-[13px] text-text-muted font-semibold">
                Student
              </Label>
              {studentsList.length > 0 && (
                <span className="text-[13px] font-mono text-text-muted tabular-nums">
                  {studentsList.filter(st => {
                    const q = studentFilter.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      st.name.toLowerCase().includes(q) ||
                      (st.roll || '').toLowerCase().includes(q) ||
                      (st.student_id || '').toLowerCase().includes(q)
                    );
                  }).length}/{studentsList.length}
                </span>
              )}
            </div>
            <div className="flex gap-1.5">
              <Input
                id="collect-student-filter"
                name="student_filter"
                value={studentFilter}
                onChange={e => setStudentFilter(e.target.value)}
                placeholder="Quick filter..."
                disabled={studentsList.length === 0}
                aria-label="Filter student dropdown"
                className="w-28 sm:w-32"
              />
              <Select value={selectedStudentId} onValueChange={handleStudentDropdownChange} disabled={studentsList.length === 0}>
                <SelectTrigger id="collect-student-select" aria-label="Select Student" className="flex-1 text-sm">
                  <SelectValue placeholder="Select Student" />
                </SelectTrigger>
                <SelectContent>
                  {studentsList
                    .filter(st => {
                      const q = studentFilter.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        st.name.toLowerCase().includes(q) ||
                        (st.roll || '').toLowerCase().includes(q) ||
                        (st.student_id || '').toLowerCase().includes(q)
                      );
                    })
                    .map(st => (
                      <SelectItem key={st.id} value={st.id}>{st.name} (Roll: {st.roll})</SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="hidden xl:flex h-9 items-center px-1 font-semibold text-text-muted text-xs">OR</div>

          <div className="flex-[1.6] min-w-[260px]">
            <Label htmlFor="collect-student-search" className="block text-[13px] text-text-muted font-semibold mb-1.5 px-0.5">
              Search by ID, Roll or Name
            </Label>
            <form onSubmit={handleSearch} className="flex gap-2">
              <Input
                ref={searchInputRef}
                id="collect-student-search"
                name="student_search"
                aria-label="Search student by ID, roll, or name"
                placeholder="Student ID, Roll, or Name..."
                value={searchId}
                onChange={e => setSearchId(e.target.value)}
                className="flex-1 min-w-[195px] font-medium px-3 text-sm"
              />
              <Button type="submit" disabled={searching} className="px-4 shrink-0" aria-label="Search student">
                {searching ? <Loader2 size={16} strokeWidth={1.75} className="animate-spin" /> : <Search size={16} strokeWidth={1.75} />}
              </Button>
            </form>
          </div>
        </div>

        {/* Inline Disambiguation List for Multi-Match Search */}
        {searchMatches.length > 1 && (
          <div
            role="region"
            aria-label="Matching students"
            className="rounded-lg bg-surface-sunken p-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2 px-1">
              <p className="text-xs font-semibold text-foreground">
                Multiple students found ({searchMatches.length}). Select the right student:
              </p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSearchMatches([])}
                className="min-h-0 h-7 px-2 text-text-muted hover:text-foreground gap-1 shrink-0"
              >
                <X size={13} aria-hidden="true" />
                Dismiss
              </Button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-0.5">
              {searchMatches.map((match) => {
                const matchClass = getJoinedName(match.classes) || 'N/A';
                const matchSection = getJoinedName(match.sections);
                return (
                  <button
                    key={match.id}
                    type="button"
                    disabled={searching}
                    onClick={() => void handlePickSearchMatch(match)}
                    className="w-full text-left rounded-xl bg-card px-3.5 py-2.5 transition-colors hover:border-primary hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-foreground truncate">{match.name}</span>
                      <span className="text-[13px] font-mono font-semibold text-foreground bg-surface-sunken px-2 py-0.5 rounded shrink-0 tabular-nums">
                        Roll: {match.roll || 'N/A'}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-text-muted">
                      <span>
                        {matchClass}{matchSection ? ` • ${matchSection}` : ''}
                      </span>
                      {match.student_id && (
                        <span className="font-mono">ID: {match.student_id}</span>
                      )}
                      <span>Father: {match.father_name || 'N/A'}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* ─── Main Layout ─── */}
      {!student ? (
        <EmptyState
          icons={[Receipt, Search, UserCircle]}
          title="Select a student to collect fees"
          description="Choose a class and student above, or search by student ID, roll number, or name to load class fee structures and payment history."
          action={{
            label: "Focus Student Search",
            icon: Search,
            onClick: () => searchInputRef.current?.focus(),
          }}
        />
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

        {/* Left: Profile & Past Payments */}
        <div className="lg:col-span-4 space-y-4">
          <div className="space-y-4">
              {/* Student Card */}
              <Card className="border border-border bg-card relative overflow-hidden">
                <CardHeader className="pb-3">
                  <div className="w-12 h-12 bg-surface-sunken rounded-full flex items-center justify-center mb-3 shadow-none border-0">
                    <UserCircle className="w-7 h-7 text-muted-foreground" strokeWidth={1.5} />
                  </div>
                  <CardTitle className="text-lg font-semibold text-foreground tracking-tight">{student.name}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4 pt-0">
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <p className="text-muted-foreground text-[13px] font-semibold mb-1">Class</p>
                      <p className="font-semibold text-foreground">{getJoinedName(student.classes)}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground text-[13px] font-semibold mb-1">Section</p>
                      <p className="font-semibold text-foreground">{getJoinedName(student.sections) || 'N/A'}</p>
                    </div>
                    <div className="col-span-2">
                      <p className="text-muted-foreground text-[13px] font-semibold mb-1">Roll</p>
                      <span className="font-mono text-foreground font-semibold bg-surface-sunken px-2.5 py-1 rounded-md inline-block">{student.roll || student.student_id}</span>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Payment Status & Arrears */}
              <Card className="border border-border bg-card">
                <CardContent className="pt-5 space-y-4">
                  <h2 className="text-[14px] font-semibold text-foreground flex items-center gap-1.5">
                    <WarningCircle size={14} strokeWidth={1.5} className="text-[var(--warning-text)]" /> Payment Summary ({paymentYear})
                  </h2>

                  {(() => {
                    const summaryOutstanding = cumulativeUnpaidSummary
                      ? cumulativeUnpaidSummary.outstanding
                      : totalArrears;
                    const unpaidMonthsCount = cumulativeUnpaidSummary?.unpaid_months?.length ?? 0;
                    const hasOutstanding = summaryOutstanding > 0;
                    const labelText = totalArrears > 0
                      ? 'Outstanding Arrears'
                      : unpaidMonthsCount > 0
                        ? `Unpaid Dues (${unpaidMonthsCount} mo)`
                        : 'Clear (No Arrears)';
                    return (
                      <div className={`rounded-lg p-3.5 flex justify-between items-center gap-3 ${hasOutstanding ? 'bg-[var(--danger-bg)] border border-[var(--danger-border)]' : 'bg-surface-sunken'}`}>
                        <span className={`text-sm font-semibold tracking-tight min-w-0 ${hasOutstanding ? 'text-[var(--danger-text)]' : 'text-foreground'}`}>
                          {labelText}
                        </span>
                        <span className={`text-xl font-semibold font-mono tracking-tighter tabular-nums shrink-0 text-right ${hasOutstanding ? 'text-[var(--danger-text)]' : 'text-muted-foreground'}`}>
                          {formatTaka(summaryOutstanding)}
                        </span>
                      </div>
                    );
                  })()}

                  {paidMonths.length > 0 && (
                    <div>
                      <p className="text-[13px] font-semibold text-muted-foreground mb-2">Fully Paid Months</p>
                      <div className="flex flex-wrap gap-1.5">
                        {[...paidMonths].sort((a, b) => a - b).map(m => (
                          <Badge key={m} className="bg-[var(--success-bg)] text-[var(--success-text)] border border-[var(--success-border)] text-[13px] px-2 py-0.5">
                            <CheckCircle2 size={12} strokeWidth={2} className="mr-1" />{getMonthName(m)}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {Object.keys(partiallyPaidMonths).length > 0 && (
                    <div>
                      <p className="text-[13px] font-semibold text-[var(--warning-text)] mb-2">Partially Paid Months</p>
                      <div className="flex flex-wrap gap-1.5">
                        {Object.entries(partiallyPaidMonths).map(([mStr, info]) => {
                          const mNum = parseInt(mStr, 10);
                          const remainingDueOnMonth = info.scheduled - info.paid;
                          return (
                            <Badge key={mStr} variant="outline" className="bg-[var(--warning-bg)] text-[var(--warning-text)] border-[var(--warning-border)] text-[13px] px-2 py-0.5">
                              {getMonthName(mNum)} (Paid: {formatTaka(info.paid)}, Due: {formatTaka(remainingDueOnMonth)})
                            </Badge>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Past Payments History with Print and Void Actions */}
                  {pastPayments.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-border">
                      <p className="text-[13px] font-semibold text-muted-foreground flex items-center gap-1.5">
                        <ClockCounterClockwise size={14} strokeWidth={1.5} /> Payment History ({pastPayments.length})
                      </p>
                      <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
                        {pastPayments.map(p => {
                          const isVoid = isPaymentVoid(p);
                          const net = Number(p.amount_due) + Number(p.fine || 0) - Number(p.discount || 0);
                          const remaining = roundCurrency(net - Number(p.amount_paid));

                          return (
                            <div key={p.id || p.receipt_number} className={`p-3 rounded-lg border text-xs ${isVoid ? 'bg-surface-sunken border-dashed border-[var(--danger-border)] opacity-60' : 'bg-surface-sunken border-border'}`}>
                              <div className="flex justify-between items-start gap-3">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <p className="font-semibold text-foreground">{formatDhakaDate(p.payment_date)}</p>
                                    {isVoid && <Badge variant="outline" className="bg-[var(--danger-bg)] text-[var(--danger-text)] border-[var(--danger-border)] text-[13px] font-semibold px-1.5 h-4">VOIDED</Badge>}
                                  </div>
                                  <p className="text-[13px] text-muted-foreground font-mono mt-0.5">{p.receipt_number}</p>
                                </div>
                                <div className="text-right shrink-0">
                                  <p className={`font-mono font-semibold text-sm tabular-nums ${isVoid ? 'line-through text-muted-foreground' : 'text-foreground'}`}>{formatTaka(p.amount_paid)}</p>
                                  {!isVoid && remaining > 0 && (
                                    <p className="text-[13px] text-[var(--danger-text)] font-semibold">Due: {formatTaka(remaining)}</p>
                                  )}
                                </div>
                              </div>

                              <div className="mt-2.5 pt-2 border-t border-border flex items-center justify-between gap-2">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleViewReceipt(p)}
                                  className="h-6 px-2 text-[13px] text-foreground hover:bg-surface-hover border-border shadow-none"
                                >
                                  <Printer size={11} className="mr-1" /> View Receipt
                                </Button>

                                {!isVoid && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => handleOpenVoidDialog(p)}
                                    className="h-6 px-2 text-[13px] text-[var(--danger-text)] hover:bg-[var(--danger-bg)]"
                                  >
                                    <Ban size={11} className="mr-1" /> Void Payment
                                  </Button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
        </div>

        {/* Right: Billing & Fee Allocations */}
        <div className="lg:col-span-8">
          <Card className="border border-border bg-card">
            <CardHeader className="border-b border-border pb-4">
              <CardTitle className="flex items-center gap-2 text-lg font-semibold text-foreground tracking-tight">
                <Receipt size={20} strokeWidth={1.5} className="text-muted-foreground" /> Billing Details
              </CardTitle>
              {usingDefaultFees && (
                <div className="mt-3 rounded-lg border border-[var(--warning-border)] bg-[var(--warning-bg)] px-3 py-2 text-xs text-[var(--warning-text)] flex items-center justify-between gap-2 flex-wrap">
                  <span>
                    No active Fee Structure found for {getJoinedName(student.classes) || 'this class'} ({paymentYear}). Showing fallback amounts.
                  </span>
                  <Link href="/finance/fee-structure" className="font-semibold underline underline-offset-2 hover:opacity-80 shrink-0">
                    Configure Fee Structure
                  </Link>
                </div>
              )}
            </CardHeader>
            <CardContent className="pt-6 grid grid-cols-1 md:grid-cols-2 gap-8">

              {/* Fee Selection */}
              <div className="space-y-4">
                <h2 className="text-[15px] font-semibold text-foreground px-1">Select Fees &amp; Months</h2>

                {/* Month Grid */}
                <div className="space-y-2">
                  <div className="flex justify-between items-end px-1">
                    <span id="collect-months-label" className="text-[13px] font-semibold text-text-muted">
                      Monthly Fee Months
                    </span>
                    <span className="text-[13px] font-semibold text-text-muted bg-surface-sunken px-1.5 rounded-sm tabular-nums">
                      {activeMonths.length} selected
                    </span>
                  </div>
                  <div
                    role="group"
                    aria-labelledby="collect-months-label"
                    className="grid grid-cols-4 sm:grid-cols-6 gap-1.5"
                  >
                    {Array.from({ length: 12 }).map((_, i) => {
                      const mNum = i + 1;
                      const mStr = mNum.toString();
                      const monthShort = new Date(2000, i).toLocaleString('en-US', { month: 'short' });
                      const isPaid = paidMonths.includes(mNum);
                      const isSelected = paymentMonths.includes(mStr) && !isPaid;
                      return (
                        <button
                          key={mStr}
                          type="button"
                          disabled={isPaid}
                          aria-label={isPaid ? `${monthShort} — Paid` : isSelected ? `${monthShort} — Selected` : monthShort}
                          aria-pressed={!isPaid ? isSelected : undefined}
                          onClick={() => {
                            if (isPaid) return;
                            if (isSelected) {
                              setPaymentMonths(prev => prev.filter(m => m !== mStr));
                            } else {
                              setPaymentMonths(prev => [...prev, mStr].sort((a, b) => parseInt(a, 10) - parseInt(b, 10)));
                            }
                          }}
                          className={`min-h-[40px] sm:min-h-[36px] text-xs font-semibold rounded-lg transition-all relative overflow-hidden flex items-center justify-center gap-1
                            ${isPaid
                              ? 'bg-[var(--success-bg)] text-[var(--success-text)] border border-[var(--success-border)] cursor-not-allowed'
                              : isSelected
                                ? 'bg-primary text-primary-foreground border border-primary'
                                : 'bg-surface-sunken text-foreground border border-transparent hover:bg-surface-hover shadow-none'
                            }`}
                        >
                          <span>{monthShort}</span>
                          {isPaid && <Check className="size-3.5 shrink-0" strokeWidth={2.5} aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Year */}
                <div className="flex items-center gap-3 px-1">
                  <Label htmlFor="collect-payment-year" className="text-[13px] text-text-muted whitespace-nowrap">
                    Academic Year
                  </Label>
                  <Input
                    id="collect-payment-year"
                    name="payment_year"
                    type="number"
                    inputMode="numeric"
                    className="text-base sm:text-sm font-semibold border-0 shadow-none w-28 tabular-nums focus-visible:ring-1 focus-visible:ring-ring/30"
                    value={paymentYear}
                    onChange={e => {
                      arrearsManualRef.current = false;
                      setPaymentYear(e.target.value);
                    }}
                  />
                </div>

                {/* Fee Items */}
                {fees.length > 0 && fees.some(f => !isMonthlyFee(f.type) && !isPerExamFee(f.type)) && fees.filter(f => !isMonthlyFee(f.type) && !isPerExamFee(f.type)).every(f => paidYearlyFees.includes(f.type.toLowerCase().trim())) && (
                  <div className="flex items-center gap-2 p-3 bg-surface-sunken text-muted-foreground rounded-lg text-xs font-medium mb-2">
                    <CheckCircle2 className="size-4 text-primary shrink-0" />
                    <span>All annual and session fees for Academic Year {paymentYear} are cleared. You can collect monthly fees or arrears below.</span>
                  </div>
                )}
                <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                  {fees.map((fee, idx) => {
                    const monthly = isMonthlyFee(fee.type);
                    const perExam = isPerExamFee(fee.type);
                    const locked = !monthly && !perExam && paidYearlyFees.includes(fee.type.toLowerCase().trim());
                    const feeSlug = (fee.type || `fee-${idx}`).toLowerCase().replace(/[^a-z0-9_-]/g, '-');
                    const checkboxId = `fee-check-${feeSlug}-${idx}`;
                    const amountInputId = `fee-amount-${feeSlug}-${idx}`;

                    const relevantExams = perExam
                      ? examList.filter(e => {
                          if (fee.type === 'mct_exam') return e.exam_type === 'mct';
                          if (fee.type === 'semester_exam') return e.exam_type === 'semester';
                          return e.exam_type === 'mct' || e.exam_type === 'semester';
                        })
                      : [];

                    return (
                      <div key={fee.type || idx} className="space-y-1.5">
                        <div className={`flex items-center gap-3 p-3 rounded-lg border transition-all shadow-none
                          ${locked ? 'opacity-50 cursor-not-allowed bg-surface-sunken border-transparent' : fee.selected ? 'bg-surface-sunken border-primary' : 'bg-surface-sunken border-transparent hover:bg-surface-hover'}`}
                        >
                          <label
                            htmlFor={checkboxId}
                            className={`flex items-center gap-3 flex-1 min-w-0 ${locked ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                          >
                            <Checkbox
                              id={checkboxId}
                              disabled={locked}
                              checked={fee.selected || locked}
                              onCheckedChange={() => !locked && toggleFee(idx)}
                              className="border-border data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                            />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-semibold text-foreground flex items-center gap-2 flex-wrap">
                                {fee.label}
                                {locked && <Badge className="bg-surface-sunken text-text-muted border-0 text-[13px] px-1.5 h-4">PAID</Badge>}
                                {monthly && <Badge className="bg-surface-sunken text-text-muted border-0 text-[13px] px-1.5 h-4">Monthly</Badge>}
                                {perExam && <Badge className="bg-surface-sunken text-text-muted border-0 text-[13px] px-1.5 h-4">Per Exam</Badge>}
                              </p>
                            </div>
                          </label>
                          <Input
                            id={amountInputId}
                            name={amountInputId}
                            aria-label={`${fee.label} amount in BDT`}
                            type="number"
                            inputMode="decimal"
                            value={fee.amount}
                            onChange={e => handleAmountChange(idx, e.target.value)}
                            disabled={!fee.selected || locked}
                            className="w-24 h-8 border text-right tabular-nums text-base sm:text-sm px-2 font-mono font-semibold focus-visible:ring-1 focus-visible:ring-ring/30 disabled:opacity-100 text-foreground"
                          />
                        </div>

                        {/* Exam selector for per-exam fees */}
                        {perExam && fee.selected && (
                          <div className="ml-9 mr-1 mt-2 space-y-1.5 border-l-2 border-border pl-3 py-1">
                            {relevantExams.map(exam => {
                              const examKey = `${fee.type.toLowerCase().trim()}__${exam.name}`;
                              const isPaidExam = paidExamFees.includes(examKey);
                              const selectedExams = selectedExamForFee[fee.type] || [];
                              const isSelected = selectedExams.includes(exam.id);
                              const examCheckboxId = `exam-check-${feeSlug}-${exam.id}`;

                              return (
                                <label
                                  key={exam.id}
                                  htmlFor={examCheckboxId}
                                  className={`flex items-center gap-2 p-2 rounded-lg transition-all ${isPaidExam ? 'opacity-50 cursor-not-allowed bg-surface-sunken' : isSelected ? 'bg-primary/5 cursor-pointer' : 'hover:bg-surface-hover cursor-pointer'}`}
                                >
                                  <Checkbox
                                    id={examCheckboxId}
                                    disabled={isPaidExam}
                                    checked={isSelected || isPaidExam}
                                    onCheckedChange={(checked) => {
                                      setSelectedExamForFee(prev => {
                                        const curr = prev[fee.type] || [];
                                        if (checked) return { ...prev, [fee.type]: [...curr, exam.id] };
                                        return { ...prev, [fee.type]: curr.filter(id => id !== exam.id) };
                                      });
                                    }}
                                    className="h-4 w-4 border-border data-[state=checked]:bg-primary"
                                  />
                                  <span className="font-semibold text-foreground">{exam.name} {isPaidExam && <Badge className="ml-1.5 bg-surface-sunken text-text-muted border-0 text-[13px] px-1.5 h-4">PAID</Badge>}</span>
                                </label>
                              );
                            })}
                            {relevantExams.length === 0 && <p className="text-[13px] font-semibold text-text-muted">No exams found</p>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {fees.length === 0 && <p className="text-xs text-center text-text-muted py-10">No fee structures configured.</p>}
                </div>
              </div>

              {/* Summary & Checkout */}
              <div className="space-y-5">
                <h2 className="text-[15px] font-semibold text-foreground px-1">Payment Summary</h2>

                <div className="bg-surface-sunken p-5 rounded-lg space-y-4">
                  <div className="flex justify-between items-center gap-3 text-sm">
                    <span className="text-muted-foreground font-semibold tracking-tight">Fee Total</span>
                    <span className="font-mono font-semibold text-foreground tabular-nums shrink-0 text-right">{formatTaka(totalDue)}</span>
                  </div>

                  {/* Arrears */}
                  <div className="flex justify-between items-center gap-3 text-sm border-t border-border pt-4">
                    <div className="flex flex-col min-w-0">
                      <Label htmlFor="collect-arrears-amount" className="text-[var(--danger-text)] tracking-tight text-sm cursor-pointer">
                        Arrears
                      </Label>
                      {totalArrears > 0 && (
                        <span className="text-[13px] font-semibold text-[var(--danger-text)]">Available: {formatTaka(totalArrears)}</span>
                      )}
                    </div>
                    <Input
                      id="collect-arrears-amount"
                      name="arrears_amount"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      className="w-28 shrink-0 text-base sm:text-sm text-right tabular-nums text-[var(--warning-text)] font-mono font-semibold"
                      value={arrearsToPayStr}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === "" || Number(val) >= 0) {
                          arrearsManualRef.current = true;
                          setArrearsToPayStr(val);
                        }
                      }}
                      placeholder="0"
                    />
                  </div>

                  {/* Discount */}
                  <div className="flex justify-between items-center gap-3 text-sm border-t border-border pt-4">
                    <Label htmlFor="collect-discount-amount" className="text-muted-foreground tracking-tight text-sm cursor-pointer">
                      Authorized Discount
                    </Label>
                    <Input
                      id="collect-discount-amount"
                      name="discount_amount"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      className="w-28 shrink-0 text-base sm:text-sm text-right tabular-nums text-[var(--danger-text)] font-mono font-semibold"
                      value={discount}
                      onChange={(e) => setDiscount(e.target.value)}
                      placeholder="0"
                    />
                  </div>

                  {/* Late Fine (Optional) */}
                  <div className="flex justify-between items-center gap-3 text-sm border-t border-border pt-4">
                    <Label htmlFor="collect-late-fine" className="text-muted-foreground tracking-tight text-sm cursor-pointer">
                      Late Fine <span className="text-[13px] font-semibold text-text-muted ml-1">(optional)</span>
                    </Label>
                    <Input
                      id="collect-late-fine"
                      name="late_fine"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      className="w-28 shrink-0 text-base sm:text-sm text-right tabular-nums text-foreground font-mono font-semibold"
                      value={lateFineStr}
                      onChange={(e) => setLateFineStr(e.target.value)}
                      placeholder="0"
                    />
                  </div>

                  <div className="flex justify-between items-center gap-3 text-sm border-t border-border pt-4">
                    <span className="font-semibold text-foreground tracking-tight">Net Payable</span>
                    <span className="font-mono font-semibold text-lg text-foreground tracking-tighter tabular-nums shrink-0 text-right">{formatTaka(netPayable)}</span>
                  </div>

                  <div className="space-y-1.5 border-t border-border pt-4">
                    <Label htmlFor="amount-being-paid" className="text-foreground">
                      Amount Being Paid (BDT)
                    </Label>
                    <Input
                      id="amount-being-paid"
                      name="amount_being_paid"
                      type="number"
                      inputMode="decimal"
                      className="w-full font-mono font-semibold text-lg text-right text-foreground tabular-nums"
                      value={amountPaidStr}
                      onChange={(e) => setAmountPaidStr(e.target.value)}
                      placeholder={netPayable.toString()}
                    />
                  </div>

                  {remainingDue > 0 && (
                    <div className="flex justify-between items-center gap-3 pt-3 border-t border-dashed border-[var(--danger-border)]">
                      <span className="text-sm font-semibold text-[var(--danger-text)] tracking-tight">Remaining Due</span>
                      <span className="text-xl font-semibold text-[var(--danger-text)] font-mono tracking-tighter tabular-nums shrink-0 text-right">{formatTaka(remainingDue)}</span>
                    </div>
                  )}
                </div>

                {/* Method & Notes */}
                <div className="space-y-3 px-1">
                  <Label htmlFor="collect-payment-method" className="text-[13px] font-semibold text-text-muted">
                    Payment Method &amp; Reference
                  </Label>
                  <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                    <SelectTrigger id="collect-payment-method" ><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cash">Cash Payment</SelectItem>
                      <SelectItem value="bank">Bank Transfer</SelectItem>
                      <SelectItem value="mobile_banking">Mobile Banking (bKash / Nagad)</SelectItem>
                    </SelectContent>
                  </Select>
                  <Label htmlFor="collect-payment-note" className="sr-only">
                    Optional remarks or transaction reference
                  </Label>
                  <Input
                    id="collect-payment-note"
                    name="payment_note"
                    value={note}
                    onChange={e => setNote(e.target.value)}
                    placeholder="Optional remarks (e.g. bKash TrxID)"
                    
                  />

                  <Button
                    type="button"
                    size="lg"
                    className="w-full mt-2"
                    onClick={handleRequestConfirm}
                    disabled={submitting || (activeFees.length === 0 && arrearsToPayNum === 0)}
                  >
                    {submitting ? <Loader2 size={18} strokeWidth={1.5} className="mr-2 animate-spin" /> : <CheckCircle2 size={18} strokeWidth={2} className="mr-2" />}
                    Confirm Payment &amp; Generate Receipt
                  </Button>
                </div>
              </div>

            </CardContent>
          </Card>
        </div>
      </div>
      )}

      {/* ─── PRE-COMMIT PAYMENT CONFIRMATION DIALOG ─── */}
      <AlertDialog
        open={confirmDialogOpen}
        onOpenChange={(open) => {
          if (!submitting) setConfirmDialogOpen(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Fee Collection</AlertDialogTitle>
            <AlertDialogDescription>
              Verify the student and payment totals before recording this receipt.
            </AlertDialogDescription>
          </AlertDialogHeader>

          {student && (
            <div className="rounded-lg bg-surface-sunken p-4 space-y-2.5 text-sm">
              <div className="flex justify-between items-start gap-4">
                <span className="text-text-muted shrink-0">Student</span>
                <span className="font-semibold text-foreground text-right min-w-0 break-words">{student.name}</span>
              </div>
              <div className="flex justify-between items-start gap-4">
                <span className="text-text-muted shrink-0">Class / Roll</span>
                <span className="font-medium text-foreground text-right min-w-0 break-words">
                  {getJoinedName(student.classes) || 'N/A'}
                  {getJoinedName(student.sections) ? ` (${getJoinedName(student.sections)})` : ''} • Roll {student.roll || student.student_id || 'N/A'}
                </span>
              </div>
              <div className="flex justify-between items-start gap-4">
                <span className="text-text-muted shrink-0">Items</span>
                <span className="font-medium text-foreground text-right min-w-0 break-words">
                  {selectedFeeItemCount} fee {selectedFeeItemCount === 1 ? 'item' : 'items'}
                  {hasMonthlyFeeSelected && activeMonths.length > 0
                    ? ` • ${activeMonths.length} ${activeMonths.length === 1 ? 'month' : 'months'} (${selectedMonthNamesSummary})`
                    : ''}
                </span>
              </div>

              <div className="border-t border-border pt-2.5 space-y-1.5">
                <div className="flex justify-between items-baseline gap-4">
                  <span className="text-text-muted shrink-0">Fee Total</span>
                  <span className="font-mono font-medium text-foreground tabular-nums text-right shrink-0">{formatTaka(totalDue)}</span>
                </div>
                {arrearsToPayNum > 0 && (
                  <div className="flex justify-between items-baseline gap-4">
                    <span className="text-text-muted shrink-0">Arrears</span>
                    <span className="font-mono font-medium text-foreground tabular-nums text-right shrink-0">{formatTaka(arrearsToPayNum)}</span>
                  </div>
                )}
                {numDiscount > 0 && (
                  <div className="flex justify-between items-baseline gap-4">
                    <span className="text-text-muted shrink-0">Authorized Discount</span>
                    <span className="font-mono font-medium text-[var(--danger-text)] tabular-nums text-right shrink-0">-{formatTaka(numDiscount)}</span>
                  </div>
                )}
                {numFine > 0 && (
                  <div className="flex justify-between items-baseline gap-4">
                    <span className="text-text-muted shrink-0">Late Fine</span>
                    <span className="font-mono font-medium text-foreground tabular-nums text-right shrink-0">+{formatTaka(numFine)}</span>
                  </div>
                )}
              </div>

              <div className="border-t border-border pt-2.5 space-y-1.5">
                <div className="flex justify-between items-baseline gap-4">
                  <span className="font-semibold text-foreground shrink-0">Net Payable</span>
                  <span className="font-mono font-semibold text-foreground tabular-nums text-right shrink-0">{formatTaka(netPayable)}</span>
                </div>
                <div className="flex justify-between items-baseline gap-4">
                  <span className="font-semibold text-foreground shrink-0">Amount Paid</span>
                  <span className="font-mono font-semibold text-[var(--success-text)] tabular-nums text-right shrink-0">{formatTaka(actualPaid)}</span>
                </div>
                <div className="flex justify-between items-baseline gap-4">
                  <span className="text-text-muted shrink-0">Remaining Due</span>
                  <span className={`font-mono font-semibold tabular-nums text-right shrink-0 ${remainingDue > 0 ? 'text-[var(--danger-text)]' : 'text-foreground'}`}>
                    {formatTaka(remainingDue)}
                  </span>
                </div>
                <div className="flex justify-between items-baseline gap-4 pt-1">
                  <span className="text-text-muted shrink-0">Payment Method</span>
                  <span className="font-medium text-foreground text-right">{PAYMENT_METHOD_LABELS[paymentMethod] || paymentMethod}</span>
                </div>
              </div>
            </div>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel disabled={submitting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="default"
              disabled={submitting}
              onClick={(e) => {
                e.preventDefault();
                void handleSubmit();
              }}
            >
              {submitting ? (
                <>
                  <Loader2 size={15} className="mr-2 animate-spin" />
                  Recording Payment...
                </>
              ) : (
                'Confirm & Generate Receipt'
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ─── VOID PAYMENT DIALOG ─── */}
      <Credenza open={voidDialogOpen} onOpenChange={setVoidDialogOpen}>
        <CredenzaContent className="sm:max-w-[440px] border-border">
          <CredenzaHeader>
            <CredenzaTitle className="flex items-center gap-2 text-destructive">
              <ShieldAlert size={20} /> Void Tuition Payment
            </CredenzaTitle>
            <CredenzaDescription className="text-xs text-muted-foreground mt-1">
              Voiding this payment will mark the receipt as void, adjust the student&apos;s dues, and reverse the associated income ledger entry.
            </CredenzaDescription>
          </CredenzaHeader>

          {paymentToVoid && (
            <div className="space-y-3 py-2 px-4 sm:px-0">
              <div className="p-3 bg-surface-sunken rounded-md text-xs space-y-1">
                <div className="flex justify-between items-baseline gap-4">
                  <span className="text-muted-foreground font-semibold shrink-0">Receipt:</span>
                  <span className="font-mono font-semibold text-foreground text-right">{paymentToVoid.receipt_number}</span>
                </div>
                <div className="flex justify-between items-baseline gap-4">
                  <span className="text-muted-foreground font-semibold shrink-0">Amount Paid:</span>
                  <span className="font-mono font-semibold text-foreground text-right">{formatTaka(paymentToVoid.amount_paid)}</span>
                </div>
                <div className="flex justify-between items-baseline gap-4">
                  <span className="text-muted-foreground font-semibold shrink-0">Date:</span>
                  <span className="text-right">{formatDhakaDate(paymentToVoid.payment_date)}</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="void-payment-reason" className="font-semibold text-muted-foreground">
                  Reason for Voiding *
                </Label>
                <Input
                  id="void-payment-reason"
                  name="void_reason"
                  value={voidReason}
                  onChange={e => setVoidReason(e.target.value)}
                  placeholder="Wrong student or amount entered"
                  className="border border-input font-medium"
                />
              </div>
            </div>
          )}

          <CredenzaFooter className="flex gap-2 sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => setVoidDialogOpen(false)}
              disabled={voiding}
              className="border-border"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void handleConfirmVoid()}
              disabled={voiding || !voidReason.trim() || voidReason.trim().length < 3}
              className="font-medium"
            >
              {voiding ? <Loader2 size={16} className="mr-2 animate-spin" /> : <Ban size={16} className="mr-2" />}
              Confirm Void
            </Button>
          </CredenzaFooter>
        </CredenzaContent>
      </Credenza>
    </div>
  );
}
