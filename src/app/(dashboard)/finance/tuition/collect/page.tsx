'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { printHtml, printHtmlDirectly } from '@/lib/print-utils';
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { PrintPreviewModal } from "@/components/print/print-preview-modal";
import { EmptyState } from "@/components/ui/empty-state";
import { toast } from "sonner";
import { createClient } from '@/lib/supabase/client';
import { getCachedAccountantName } from '@/lib/cache/master-data-cache';
import { cleanSearchQuery } from '@/lib/search-utils';
import {
  Loader2,
  Search,
  UserCircle,
  CheckCircle2,
  Check,
  Receipt,
  Printer,
  AlertCircle as WarningCircle,
  RotateCcw as ClockCounterClockwise,
  Ban,
  ShieldAlert,
  X,
  Banknote,
  Smartphone,
  Building2,
  FileText,
  IdCard,
  ChevronDown,
  Info,
  Lock,
  Calculator,
} from "lucide-react";
import {
  formatTaka,
  formatFeeLabel,
  getMonthName,
  roundCurrency,
  isPaymentVoid,
} from '@/lib/finance-utils';
import { formatDhakaDate, getDhakaYearMonth } from '@/lib/date-utils';
import { matchesClassName } from '@/lib/class-normalization';
import { INSTITUTION_DEFAULTS, ROUTE_TERMINOLOGY } from '@/config/terminology';
import { sanitizeInstitutionalPhone } from '@/lib/utils';
import PrintReceipt from '@/components/finance/PrintReceipt';
import {
  generateFeeDemandInvoiceHtml,
  generateTuitionReceiptHtml,
  ReceiptFormat,
} from '@/lib/finance-receipt-template';
import { generateIdempotencyKey } from '@/lib/payment/idempotency';
import {
  calculateStudentCumulativeOverdue,
  computeStudentPaymentSummary,
  isMonthlyFee,
  isPerExamFee,
  isTuitionFeeType,
  type PartialPaidMonth,
  type PaymentRecord,
} from '@/lib/finance/due-calculator';
import {
  resolveSettledAdmitCardExams,
  type SettledAdmitCardExam,
} from '@/lib/exams/admit-card-eligibility';
import type { Database } from '@/lib/database.types';
import type { FeeDetailItem, PaymentStatus, TuitionReceiptData } from '@/types/finance';

type FeeItem = {
  type: string;
  amount: number;
  label: string;
  selected: boolean;
  fromStructure: boolean;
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
  accountant_name?: string;
}

interface SelectedStudentDetail {
  id: string;
  name: string;
  class_id: string;
  section_id: string | null;
  roll: string;
  student_id: string | null;
  father_name?: string | null;
  phone?: string | null;
  residence_type?: string | null;
  classes: { name: string } | { name: string }[] | null;
  sections: { name: string } | { name: string }[] | null;
}

const PAYMENT_METHOD_OPTIONS = [
  { value: 'cash', label: 'Cash', shortLabel: 'Cash', icon: Banknote },
  { value: 'mobile_banking', label: 'Mobile Banking (bKash / Nagad)', shortLabel: 'Mobile', icon: Smartphone },
  { value: 'bank', label: 'Bank Transfer', shortLabel: 'Bank', icon: Building2 },
] as const;

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: 'Cash Payment',
  bank: 'Bank Transfer',
  mobile_banking: 'Mobile Banking (bKash / Nagad)',
};

const DEFAULT_FALLBACK_FEES: FeeItem[] = [
  { type: 'tuition', amount: 1000, label: 'Tuition Fee', selected: true, fromStructure: false },
  { type: 'exam', amount: 500, label: 'Exam Fee', selected: false, fromStructure: false },
  { type: 'sports', amount: 200, label: 'Sports Fee', selected: false, fromStructure: false },
];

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
  settled_admit_card_exams?: SettledAdmitCardExam[];
  data?: {
    receipt_number: string;
    fee_type: string;
    fee_details?: FeeDetailItem[];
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

function sanitizeNonNegativeInput(val: string): string | null {
  if (val === '') return '';
  const num = Number(val);
  if (Number.isNaN(num) || num < 0) return null;
  return val;
}

export default function CollectTuitionPage() {
  const supabase = useMemo(() => createClient(), []);

  // Search & Typeahead
  const [searchId, setSearchId] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchMatches, setSearchMatches] = useState<SelectedStudentDetail[]>([]);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchSeqRef = useRef(0);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const classSeqRef = useRef(0);
  const sectionSeqRef = useRef(0);
  const studentSelectSeqRef = useRef(0);
  const loadedFeeKeyRef = useRef<string>('');
  const pendingIdempRef = useRef<{ fingerprint: string; key: string } | null>(null);
  const prevNetPayableRef = useRef<number>(0);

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
  const [cashTenderedStr, setCashTenderedStr] = useState('');
  const [note, setNote] = useState('');
  const [lateFineStr, setLateFineStr] = useState('');

  // Smart states
  const [pastPayments, setPastPayments] = useState<TuitionPaymentRow[]>([]);
  const [paidMonths, setPaidMonths] = useState<number[]>([]);
  const [partiallyPaidMonths, setPartiallyPaidMonths] = useState<Record<number, PartialPaidMonth>>({});
  const [paidMonthlyByType, setPaidMonthlyByType] = useState<Record<string, Record<number, number>>>({});
  const [otherMonthlyShortfalls, setOtherMonthlyShortfalls] = useState<Record<string, Record<number, number>>>({});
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
  const [submitValidationError, setSubmitValidationError] = useState<string | null>(null);
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [lastReceipt, setLastReceipt] = useState<TuitionReceiptData | null>(null);
  const [lastPrintedReceipt, setLastPrintedReceipt] = useState<TuitionReceiptData | null>(null);
  const [receiptMode, setReceiptMode] = useState<'new' | 'historical'>('new');
  const [showReceipt, setShowReceipt] = useState(false);
  const [receiptFormat, setReceiptFormat] = useState<ReceiptFormat>('standard');
  const [settledAdmitCardExams, setSettledAdmitCardExams] = useState<SettledAdmitCardExam[]>([]);
  const [generatingAdmitExamId, setGeneratingAdmitExamId] = useState<string | null>(null);
  const [admitCardPreview, setAdmitCardPreview] = useState<{
    open: boolean;
    title: string;
    html: string;
  }>({ open: false, title: '', html: '' });
  const admitVerifySeqRef = useRef(0);
  const admitGenerateSeqRef = useRef(0);
  const [schoolInfo, setSchoolInfo] = useState<SchoolHeaderInfo | null>(null);
  const [initDone, setInitDone] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [usingDefaultFees, setUsingDefaultFees] = useState(false);
  const didAutoLoadRef = useRef(false);

  // Voiding Dialog State
  const [voidDialogOpen, setVoidDialogOpen] = useState(false);
  const [paymentToVoid, setPaymentToVoid] = useState<TuitionPaymentRow | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidReasonError, setVoidReasonError] = useState<string | null>(null);
  const [voiding, setVoiding] = useState(false);

  const resetBilling = useCallback(() => {
    setStudent(null);
    setFees([]);
    setUsingDefaultFees(false);
    setDiscount('');
    setAmountPaidStr('');
    setCashTenderedStr('');
    setArrearsToPayStr('');
    arrearsManualRef.current = false;
    pendingIdempRef.current = null;
    loadedFeeKeyRef.current = '';
    setPastPayments([]);
    setPaidMonthlyByType({});
    setOtherMonthlyShortfalls({});
    setNote('');
    setLateFineStr('');
    setSelectedExamForFee({});
    setSubmitValidationError(null);
    setLastReceipt(null);
    setShowReceipt(false);
    admitVerifySeqRef.current += 1;
    admitGenerateSeqRef.current += 1;
    setSettledAdmitCardExams([]);
    setGeneratingAdmitExamId(null);
    setAdmitCardPreview({ open: false, title: '', html: '' });
  }, []);

  // Keyboard shortcut `/` focuses student search when not inside an input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  // ──────────────────────── Init ────────────────────────
  const runInit = useCallback(async (isCancelled?: () => boolean) => {
    setInitError(null);
    try {
      const [classRes, schoolRes, examRes, accountantName] = await Promise.all([
        supabase.from('classes').select('id, name').order('numeric_value', { ascending: true }),
        supabase
          .from('school_info')
          .select('name, address, phone, email, established_year, logo_url, website, principal_name')
          .limit(1)
          .maybeSingle(),
        supabase.from('exams').select('id, name, exam_type, term').order('term').order('exam_type'),
        getCachedAccountantName(),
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
          accountant_name: accountantName || undefined,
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
    if (!Number.isFinite(yr) || yr < 2000 || yr > 2100) return;
    const summary = computeStudentPaymentSummary(
      pastPayments.map(toPaymentRecord),
      tuitionFeeRate,
      yr
    );

    setPaidMonths(summary.paidMonths);
    setPartiallyPaidMonths(summary.partiallyPaidMonths);
    setPaidMonthlyByType(summary.paidMonthlyByType);
    setOtherMonthlyShortfalls(summary.otherMonthlyShortfalls);
    setPaidYearlyFees(summary.paidYearlyFees);
    setPaidExamFees(summary.paidExamFees);
    setTotalArrears(summary.totalArrears);
  }, [pastPayments, paymentYear, tuitionFeeRate]);

  // ──────────────────────── Remove fully paid months & auto-uncheck cleared tuition ────────────────────────
  useEffect(() => {
    setPaymentMonths((prev) => {
      const cleaned = prev.filter((m) => !paidMonths.includes(parseInt(m, 10)));
      if (cleaned.length === 0) {
        if (!paidMonths.includes(currentMonth)) {
          return [currentMonth.toString()];
        }
        for (let i = 1; i <= 12; i++) {
          if (!paidMonths.includes(i)) return [i.toString()];
        }
        return [];
      }
      return cleaned;
    });

    // When all 12 tuition months are already paid, uncheck tuition automatically so the cashier
    // can collect exam fees or arrears without hitting "Select at least one unpaid month".
    if (paidMonths.length >= 12) {
      setFees((prev) => {
        const hasCheckedTuition = prev.some((f) => f.selected && isTuitionFeeType(f.type));
        if (!hasCheckedTuition) return prev;
        return prev.map((f) => (isTuitionFeeType(f.type) ? { ...f, selected: false } : f));
      });
    }
  }, [paidMonths, currentMonth]);

  // ──────────────────────── Load student data ────────────────────────
  const selectStudentDetail = useCallback(async (
    studentDetail: SelectedStudentDetail,
    syncDropdowns: boolean
  ) => {
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    searchSeqRef.current += 1;
    const selectSeq = ++studentSelectSeqRef.current;

    setSearchMatches([]);
    resetBilling();
    setStudent(studentDetail);

    const className = getJoinedName(studentDetail.classes);
    const targetYear = paymentYear.toString();
    loadedFeeKeyRef.current = `${studentDetail.id}:${targetYear}`;

    const syncDropdownsPromise = syncDropdowns && studentDetail.class_id
      ? (async () => {
          setSelectedClassId(studentDetail.class_id);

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

          if (selectSeq !== studentSelectSeqRef.current) return;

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
          .eq('academic_year', targetYear)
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

    if (selectSeq !== studentSelectSeqRef.current) return;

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
          const aRank =
            aType === 'tuition' ? 0 : aType.includes('tuition') ? 1 : isMonthlyFee(aType) ? 2 : 3;
          const bRank =
            bType === 'tuition' ? 0 : bType.includes('tuition') ? 1 : isMonthlyFee(bType) ? 2 : 3;
          return aRank - bRank;
        });
        setUsingDefaultFees(false);
        setFees(
          sortedStructs.map((s) => ({
            type: s.fee_type,
            amount: Number(s.amount),
            label: formatFeeLabel(s.fee_type, s.description),
            selected: s.fee_type.toLowerCase().trim() === 'tuition',
            fromStructure: true,
          }))
        );
      } else {
        setUsingDefaultFees(true);
        setFees(DEFAULT_FALLBACK_FEES.map((item) => ({ ...item })));
      }
    } else {
      setUsingDefaultFees(true);
      setFees(DEFAULT_FALLBACK_FEES.map((item) => ({ ...item })));
    }

    if (pastRes.error) {
      toast.error(pastRes.error.message || "Failed to load past payment history");
    }

    setPastPayments(pastRes.data || []);
  }, [supabase, paymentYear, resetBilling]);

  const loadStudentData = useCallback(async (
    queryVal: string,
    isUUID: boolean,
    syncDropdowns = true,
    silentNotFound = false
  ) => {
    const trimmed = queryVal.trim();
    if (!trimmed) return;
    const seq = ++searchSeqRef.current;
    setSearching(true);
    if (!silentNotFound) setSearchMatches([]);

    try {
      let query = supabase
        .from('students')
        .select('id, name, student_id, roll, father_name, phone, class_id, section_id, residence_type, classes(name), sections(name)');

      if (isUUID || (trimmed.length > 20 && trimmed.includes('-'))) {
        query = query.eq('id', trimmed).limit(1);
      } else {
        const safeVal = cleanSearchQuery(trimmed);
        if (!safeVal) {
          if (!silentNotFound) toast.error("Enter a valid student ID, roll number, or name");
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
      if (seq !== searchSeqRef.current) return;

      if (error) {
        if (!silentNotFound) toast.error(error.message || "Failed to load student data");
        return;
      }

      const matches = (data || []) as SelectedStudentDetail[];

      if (matches.length === 0) {
        setSearchMatches([]);
        if (!silentNotFound) toast.error("Student not found");
        return;
      }

      const normalizedVal = trimmed.toLowerCase();
      const exactStudentIdMatch = !isUUID
        ? matches.find((m) => (m.student_id || '').trim().toLowerCase() === normalizedVal)
        : undefined;

      if (silentNotFound) {
        // Live typeahead shows clickable matches without auto-overwriting the active form
        setSearchMatches(matches);
      } else if (matches.length === 1 || exactStudentIdMatch) {
        await selectStudentDetail(exactStudentIdMatch ?? matches[0], syncDropdowns);
      } else {
        setSearchMatches(matches);
      }
    } catch (err: unknown) {
      if (seq !== searchSeqRef.current) return;
      console.error('Student load error:', err);
      if (!silentNotFound) {
        toast.error(err instanceof Error ? err.message : "Error loading student data");
      }
    } finally {
      if (seq === searchSeqRef.current) {
        setSearching(false);
      }
    }
  }, [supabase, selectStudentDetail]);

  // Live debounced search suggestions when typing 2+ characters
  useEffect(() => {
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    const trimmed = searchId.trim();
    if (trimmed.length < 2 || (trimmed.length > 20 && trimmed.includes('-'))) {
      if (trimmed.length === 0) setSearchMatches([]);
      return;
    }
    const timer = setTimeout(() => {
      searchDebounceRef.current = null;
      void loadStudentData(trimmed, false, true, true);
    }, 320);
    searchDebounceRef.current = timer;
    return () => {
      clearTimeout(timer);
      if (searchDebounceRef.current === timer) {
        searchDebounceRef.current = null;
      }
    };
  }, [searchId, loadStudentData]);

  const handlePickSearchMatch = async (match: SelectedStudentDetail) => {
    setSearching(true);
    try {
      setSearchId('');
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
    const sid = params.get('student_id') || params.get('studentId');
    if (sid) {
      void loadStudentData(sid, true);
      window.history.replaceState({}, '', '/finance/tuition/collect');
    }
  }, [initDone, loadStudentData]);

  // Reload class fee structure whenever paymentYear changes for an already-selected student
  const studentClassName = student ? getJoinedName(student.classes) : '';
  useEffect(() => {
    const clsName = studentClassName;
    if (!student?.id || !clsName || !/^\d{4}$/.test(paymentYear)) return;
    const feeKey = `${student.id}:${paymentYear}`;
    if (loadedFeeKeyRef.current === feeKey) return;
    loadedFeeKeyRef.current = feeKey;

    let cancelled = false;
    setSelectedExamForFee({});
    setDiscount('');
    setLateFineStr('');
    setNote('');
    setAmountPaidStr('');
    setCashTenderedStr('');
    arrearsManualRef.current = false;
    pendingIdempRef.current = null;

    (async () => {
      const { data: allStructs, error } = await supabase
        .from('fee_structure')
        .select('class_name, fee_type, amount, description')
        .eq('academic_year', paymentYear)
        .eq('is_active', true);
      if (cancelled) return;
      if (error) {
        toast.error(error.message || 'Failed to load class fee structure');
        return;
      }
      if (!allStructs) return;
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
          const aRank =
            aType === 'tuition' ? 0 : aType.includes('tuition') ? 1 : isMonthlyFee(aType) ? 2 : 3;
          const bRank =
            bType === 'tuition' ? 0 : bType.includes('tuition') ? 1 : isMonthlyFee(bType) ? 2 : 3;
          return aRank - bRank;
        });
        setUsingDefaultFees(false);
        setFees(
          sortedStructs.map((s) => ({
            type: s.fee_type,
            amount: Number(s.amount),
            label: formatFeeLabel(s.fee_type, s.description),
            selected: s.fee_type.toLowerCase().trim() === 'tuition',
            fromStructure: true,
          }))
        );
      } else {
        setUsingDefaultFees(true);
        setFees(DEFAULT_FALLBACK_FEES.map((item) => ({ ...item })));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [student?.id, studentClassName, paymentYear, supabase]);

  // ──────────────────────── Class/Section handlers ────────────────────────
  const handleClassChange = async (classId: string) => {
    const seq = ++classSeqRef.current;
    sectionSeqRef.current += 1;
    studentSelectSeqRef.current += 1;
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    setSelectedClassId(classId);
    setSelectedSectionId('');
    setSelectedStudentId('');
    setStudentsList([]);
    setSearchMatches([]);
    resetBilling();

    try {
      const [secRes, stuRes] = await Promise.all([
        supabase.from('sections').select('id, name').eq('class_id', classId),
        supabase.from('students').select('id, name, roll, student_id').eq('class_id', classId).order('roll'),
      ]);
      if (seq !== classSeqRef.current) return;
      if (secRes.error) toast.error(secRes.error.message || 'Failed to load sections');
      if (stuRes.error) toast.error(stuRes.error.message || 'Failed to load students');
      if (secRes.data) setSections(secRes.data);
      if (stuRes.data) setStudentsList(sortStudentsByRoll(stuRes.data));
    } catch (err: unknown) {
      if (seq !== classSeqRef.current) return;
      toast.error(err instanceof Error ? err.message : 'Failed to load class students');
    }
  };

  const handleSectionChange = async (sectionId: string) => {
    const seq = ++sectionSeqRef.current;
    studentSelectSeqRef.current += 1;
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    setSelectedSectionId(sectionId);
    setSelectedStudentId('');
    setSearchMatches([]);
    resetBilling();

    try {
      let query = supabase
        .from('students')
        .select('id, name, roll, student_id')
        .eq('class_id', selectedClassId);
      if (sectionId !== 'all') {
        if (sectionId === 'none') query = query.is('section_id', null);
        else query = query.eq('section_id', sectionId);
      }
      const { data, error } = await query.order('roll');
      if (seq !== sectionSeqRef.current) return;
      if (error) toast.error(error.message || 'Failed to load students');
      if (data) setStudentsList(sortStudentsByRoll(data));
    } catch (err: unknown) {
      if (seq !== sectionSeqRef.current) return;
      toast.error(err instanceof Error ? err.message : 'Failed to load students');
    }
  };

  const handleStudentDropdownChange = (studentId: string) => {
    setSelectedStudentId(studentId);
    void loadStudentData(studentId, true, false);
  };

  const handleSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    if (!searchId.trim()) return;
    void loadStudentData(searchId, false, true, false);
  };

  // ──────────────────────── Exact Calculations (Synced With Server) ────────────────────────
  const activeFees = useMemo(
    () =>
      fees.filter((f) => {
        if (!f.selected) return false;
        const fType = f.type.toLowerCase().trim();
        if (isPerExamFee(fType)) return true;
        if (!isMonthlyFee(fType) && fType !== 'other' && paidYearlyFees.includes(fType)) return false;
        return true;
      }),
    [fees, paidYearlyFees]
  );

  const activeMonths = useMemo(
    () =>
      paymentMonths
        .filter((m) => !paidMonths.includes(parseInt(m, 10)))
        .sort((a, b) => parseInt(a, 10) - parseInt(b, 10)),
    [paymentMonths, paidMonths]
  );

  // Returns the exact billable amount for any monthly fee item (tuition, hostel, transport, boarding)
  // on month `mNum`, accounting for prior partial or full settlements so client totals match server enforcement.
  const getMonthlyItemAmount = useCallback(
    (fee: FeeItem, mNum: number): number => {
      const fType = fee.type.toLowerCase().trim();
      if (isTuitionFeeType(fType) && partiallyPaidMonths[mNum]) {
        return roundCurrency(Math.max(0, partiallyPaidMonths[mNum].remaining));
      }
      const alreadyPaid = paidMonthlyByType[fType]?.[mNum] ?? 0;
      const baseAmount = roundCurrency(Math.max(0, Number(fee.amount) || 0));
      if (alreadyPaid > 0) {
        return roundCurrency(Math.max(0, baseAmount - alreadyPaid));
      }
      return baseAmount;
    },
    [partiallyPaidMonths, paidMonthlyByType]
  );

  // Track current-year non-tuition monthly shortfalls (e.g. hostel/transport partial balances)
  // that are already being collected directly via the monthly fee selection so Arrears isn't double-billed.
  const selectedOtherMonthlyShortfall = useMemo(() => {
    let covered = 0;
    for (const f of activeFees) {
      const fType = f.type.toLowerCase().trim();
      if (!isMonthlyFee(fType) || isTuitionFeeType(fType)) continue;
      for (const mStr of activeMonths) {
        const mNum = parseInt(mStr, 10);
        const shortfall = otherMonthlyShortfalls[fType]?.[mNum] ?? 0;
        if (shortfall > 0) {
          covered = roundCurrency(covered + shortfall);
        }
      }
    }
    return covered;
  }, [activeFees, activeMonths, otherMonthlyShortfalls]);

  const defaultArrearsToCollect = useMemo(
    () => roundCurrency(Math.max(0, totalArrears - selectedOtherMonthlyShortfall)),
    [totalArrears, selectedOtherMonthlyShortfall]
  );

  useEffect(() => {
    if (!arrearsManualRef.current) {
      setArrearsToPayStr(defaultArrearsToCollect > 0 ? defaultArrearsToCollect.toString() : '');
    }
  }, [defaultArrearsToCollect]);

  // Build preview + submission line items from one single source of truth
  const billableLineItems = useMemo<Array<FeeDetailItem & { displayLabel: string; isPartialBalance?: boolean }>>(() => {
    const items: Array<FeeDetailItem & { displayLabel: string; isPartialBalance?: boolean }> = [];
    const yr = parseInt(paymentYear, 10) || currentYear;

    for (const f of activeFees) {
      if (isMonthlyFee(f.type)) {
        const fType = f.type.toLowerCase().trim();
        for (const mStr of activeMonths) {
          const mNum = parseInt(mStr, 10);
          const amt = getMonthlyItemAmount(f, mNum);
          if (amt <= 0) continue;
          const isPartial = Boolean(
            (isTuitionFeeType(fType) && partiallyPaidMonths[mNum]) ||
              (!isTuitionFeeType(fType) && (paidMonthlyByType[fType]?.[mNum] ?? 0) > 0)
          );
          items.push({
            type: f.type,
            amount: amt,
            month: mNum,
            year: yr,
            displayLabel: `${f.label} (${getMonthName(mNum).slice(0, 3)}${isPartial ? ' bal.' : ''})`,
            isPartialBalance: isPartial,
          });
        }
      } else if (isPerExamFee(f.type)) {
        const selected = selectedExamForFee[f.type] || [];
        for (const examId of selected) {
          const exam = examList.find((e) => e.id === examId);
          items.push({
            type: f.type,
            amount: roundCurrency(Math.max(0, Number(f.amount) || 0)),
            year: yr,
            exam_id: examId,
            exam_name: exam?.name || '',
            displayLabel: `${f.label} (${exam?.name || 'Exam'})`,
          });
        }
      } else {
        items.push({
          type: f.type,
          amount: roundCurrency(Math.max(0, Number(f.amount) || 0)),
          year: yr,
          description: f.type.toLowerCase().trim() === 'other' ? f.label : undefined,
          displayLabel: f.label,
        });
      }
    }

    const arrearsAmt = roundCurrency(Math.max(0, Number(arrearsToPayStr) || 0));
    if (arrearsAmt > 0) {
      items.push({
        type: 'arrears',
        amount: arrearsAmt,
        year: yr,
        displayLabel: 'Previous Outstanding Arrears',
      });
    }

    return items;
  }, [
    activeFees,
    activeMonths,
    arrearsToPayStr,
    currentYear,
    examList,
    getMonthlyItemAmount,
    paidMonthlyByType,
    partiallyPaidMonths,
    paymentYear,
    selectedExamForFee,
  ]);

  const totalDue = useMemo(
    () =>
      billableLineItems
        .filter((item) => item.type !== 'arrears')
        .reduce((sum, item) => roundCurrency(sum + Number(item.amount || 0)), 0),
    [billableLineItems]
  );

  const arrearsToPayNum = roundCurrency(Math.max(0, Number(arrearsToPayStr) || 0));
  const numFine = roundCurrency(Math.max(0, Number(lateFineStr) || 0));
  const numDiscount = roundCurrency(Math.max(0, Number(discount) || 0));
  const grossPayable = roundCurrency(totalDue + arrearsToPayNum + numFine);
  const discountExceedsGross = numDiscount > grossPayable;
  const netPayable = roundCurrency(Math.max(0, grossPayable - numDiscount));

  const parsedCustomPaid = amountPaidStr === '' ? null : roundCurrency(Number(amountPaidStr));
  const actualPaid =
    parsedCustomPaid === null || Number.isNaN(parsedCustomPaid)
      ? netPayable
      : Math.max(0, parsedCustomPaid);
  const isOverpayment = parsedCustomPaid !== null && !Number.isNaN(parsedCustomPaid) && parsedCustomPaid > netPayable;
  const remainingDue = roundCurrency(Math.max(0, netPayable - actualPaid));

  // Auto-clear a stale partial payment ONLY when netPayable shrinks below it
  // (never while the cashier is actively typing into Amount Collecting, so overpayment errors stay visible).
  useEffect(() => {
    const prevNet = prevNetPayableRef.current;
    prevNetPayableRef.current = netPayable;
    if (netPayable < prevNet && amountPaidStr !== '' && Number(amountPaidStr) > netPayable) {
      setAmountPaidStr('');
    }
  }, [netPayable, amountPaidStr]);

  const cashTenderedNum = cashTenderedStr === '' ? 0 : roundCurrency(Math.max(0, Number(cashTenderedStr) || 0));
  const cashChangeDue = cashTenderedNum >= actualPaid ? roundCurrency(cashTenderedNum - actualPaid) : 0;

  const cumulativeUnpaidSummary = useMemo(() => {
    if (!student) return null;
    const yr = parseInt(paymentYear, 10);
    const { year: dhakaYear, month: dhakaMonth } = getDhakaYearMonth();
    if (yr > dhakaYear) return null;
    const maxMonth = yr < dhakaYear ? 12 : dhakaMonth;
    return calculateStudentCumulativeOverdue({
      student: { id: student.id, name: student.name, roll: student.roll, phone: student.phone ?? null },
      className: getJoinedName(student.classes) || '',
      maxMonth,
      year: yr,
      scheduledFee: tuitionFeeRate,
      payments: pastPayments.map(toPaymentRecord),
    });
  }, [student, paymentYear, tuitionFeeRate, pastPayments]);

  const toggleFee = (idx: number) => {
    const target = fees[idx];
    if (!target) return;
    const nextSelected = !target.selected;
    setFees((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, selected: nextSelected } : item))
    );

    // Auto-select the first unpaid exam when checking a per-exam fee to prevent empty-exam errors
    if (nextSelected && isPerExamFee(target.type)) {
      const relevant = examList.filter((e) => {
        if (target.type === 'mct_exam') return e.exam_type === 'mct';
        if (target.type === 'semester_exam') return e.exam_type === 'semester';
        return e.exam_type === 'mct' || e.exam_type === 'semester';
      });
      const existing = selectedExamForFee[target.type] || [];
      if (existing.length === 0) {
        const firstUnpaid = relevant.find(
          (e) => !paidExamFees.includes(`${target.type.toLowerCase().trim()}__${e.name.toLowerCase().trim()}`)
        );
        if (firstUnpaid) {
          setSelectedExamForFee((prev) => ({
            ...prev,
            [target.type]: [firstUnpaid.id],
          }));
        }
      }
    }
  };

  const handleAmountChange = (idx: number, val: string) => {
    const cleaned = sanitizeNonNegativeInput(val);
    if (cleaned === null) return;
    setFees((prev) =>
      prev.map((item, i) =>
        i === idx ? { ...item, amount: roundCurrency(Number(cleaned) || 0) } : item
      )
    );
  };

  const handleSelectUnpaidUpToCurrent = () => {
    const yr = parseInt(paymentYear, 10) || currentYear;
    const capMonth = yr < currentYear ? 12 : currentMonth;
    const unpaid: string[] = [];
    for (let m = 1; m <= capMonth; m++) {
      if (!paidMonths.includes(m)) {
        unpaid.push(String(m));
      }
    }
    if (unpaid.length === 0) {
      toast.info(`All months up to ${getMonthName(capMonth)} are already paid.`);
      return;
    }
    setPaymentMonths(unpaid);
    // Ensure tuition fee is selected when quick-selecting unpaid months
    setFees((prev) => {
      const hasMonthlySelected = prev.some((f) => f.selected && isMonthlyFee(f.type));
      if (hasMonthlySelected) return prev;
      return prev.map((f) =>
        isTuitionFeeType(f.type) ? { ...f, selected: true } : f
      );
    });
  };

  const handlePrintDemandInvoice = () => {
    if (!student || !cumulativeUnpaidSummary || cumulativeUnpaidSummary.outstanding <= 0) {
      toast.info('No outstanding dues found for this student.');
      return;
    }
    const yr = parseInt(paymentYear, 10) || currentYear;
    const items: Array<{
      description: string;
      period?: string;
      amountDue: number;
      amountPaid: number;
      balance: number;
    }> = [];

    for (const m of cumulativeUnpaidSummary.unpaid_months || []) {
      const partial = partiallyPaidMonths[m];
      const scheduled = partial ? partial.scheduled : tuitionFeeRate;
      const paid = partial ? partial.paid : 0;
      const balance = roundCurrency(Math.max(0, scheduled - paid));
      if (balance > 0) {
        items.push({
          description: 'Monthly Tuition Fee',
          period: `${getMonthName(m)} ${yr}`,
          amountDue: scheduled,
          amountPaid: paid,
          balance,
        });
      }
    }
    if (totalArrears > 0) {
      items.push({
        description: 'Previous Outstanding Arrears',
        period: `Session ${yr}`,
        amountDue: totalArrears,
        amountPaid: 0,
        balance: totalArrears,
      });
    }

    const html = generateFeeDemandInvoiceHtml(
      {
        academicYear: yr,
        student: {
          name: student.name,
          roll: student.roll,
          studentId: student.student_id,
          className: getJoinedName(student.classes) || 'N/A',
          section: getJoinedName(student.sections) || undefined,
          guardianPhone: student.phone || undefined,
        },
        items,
        totalDue: cumulativeUnpaidSummary.amount_due,
        totalPaid: cumulativeUnpaidSummary.amount_paid,
        balanceDue: cumulativeUnpaidSummary.outstanding,
        daysOverdue: cumulativeUnpaidSummary.days_overdue,
        school: schoolInfo || undefined,
      },
      { school: schoolInfo || undefined }
    );
    printHtml(html);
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
        roll: student?.roll || p.roll || '',
        student_id: student?.student_id || undefined,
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
      collected_by: 'Accounts Office',
      status: statusValue,
      note: p.note || undefined,
      is_computer_generated: true,
    };

    setLastReceipt(receiptData);
    setReceiptMode('historical');
    setShowReceipt(true);
    setAdmitCardPreview({ open: false, title: '', html: '' });

    const verifySeq = ++admitVerifySeqRef.current;
    admitGenerateSeqRef.current += 1;
    setGeneratingAdmitExamId(null);
    setSettledAdmitCardExams([]);

    const targetStudentId = p.student_id || student?.id || '';
    const receiptNet = roundCurrency(
      Number(p.amount_due || 0) + Number(p.fine || 0) - Number(p.discount || 0)
    );
    const receiptRemaining = roundCurrency(Math.max(0, receiptNet - Number(p.amount_paid || 0)));

    // Never show Print Admit Card on a voided or partial receipt itself
    if (!isVoid && receiptRemaining <= 0 && targetStudentId && examList.length > 0) {
      const paymentRecord = toPaymentRecord(p);
      const className = getJoinedName(student?.classes) || p.class_name || '';
      const candidateExams = resolveSettledAdmitCardExams({
        studentId: targetStudentId,
        className,
        academicYear: p.year,
        payment: paymentRecord,
        allStudentPayments: pastPayments.map(toPaymentRecord),
        feeStructures: [],
        exams: examList,
      });

      if (candidateExams.length > 0) {
        void (async () => {
          try {
            const checks = await Promise.all(
              candidateExams.map(async (candidate): Promise<SettledAdmitCardExam | null> => {
                const params = new URLSearchParams({
                  exam_id: candidate.exam_id,
                  student_id: targetStudentId,
                  academic_year: String(p.year),
                });
                const res = await fetch(`/api/exams/admit-cards/eligibility?${params.toString()}`);
                if (!res.ok) return null;
                const json = (await res.json()) as {
                  success?: boolean;
                  data?: {
                    students?: Array<{
                      id: string;
                      eligibility?: { isFeePaid?: boolean } | null;
                    }>;
                  };
                };
                const stuRow = json.data?.students?.find((s) => s.id === targetStudentId);
                return json.success && stuRow?.eligibility?.isFeePaid === true
                  ? { ...candidate, academic_year: String(p.year) }
                  : null;
              })
            );
            if (verifySeq !== admitVerifySeqRef.current) return;
            setSettledAdmitCardExams(
              checks.filter((item): item is SettledAdmitCardExam => item !== null)
            );
          } catch {
            if (verifySeq === admitVerifySeqRef.current) {
              setSettledAdmitCardExams([]);
            }
          }
        })();
      }
    }

    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // ──────────────────────── Submit Payment ────────────────────────
  const canConfirm =
    !submitting &&
    Boolean(student) &&
    billableLineItems.length > 0 &&
    !discountExceedsGross &&
    !isOverpayment &&
    actualPaid > 0;

  useEffect(() => {
    if (canConfirm && submitValidationError) {
      setSubmitValidationError(null);
    }
  }, [canConfirm, submitValidationError]);

  const getSubmitValidationError = (): string | null => {
    if (!student) {
      return 'Select a student first.';
    }
    const hasMonthlyChecked = activeFees.some((f) => isMonthlyFee(f.type));
    if (hasMonthlyChecked && activeMonths.length === 0) {
      return 'Select at least one unpaid month for the monthly fee.';
    }
    for (const f of activeFees) {
      if (isPerExamFee(f.type)) {
        const selected = selectedExamForFee[f.type] || [];
        if (selected.length === 0) {
          return `Select at least one exam term under ${f.label}.`;
        }
      }
    }
    if (billableLineItems.length === 0) {
      return 'Select at least one fee item to collect.';
    }
    if (discountExceedsGross) {
      return 'Authorized discount cannot exceed total payable amount.';
    }
    if (isOverpayment) {
      return `Amount paid (${formatTaka(actualPaid)}) cannot exceed net payable (${formatTaka(netPayable)}).`;
    }
    if (actualPaid <= 0) {
      return 'Payment amount must be greater than BDT 0.';
    }
    return null;
  };

  const validateBeforeSubmit = (): boolean => {
    const errMsg = getSubmitValidationError();
    if (errMsg) {
      setSubmitValidationError(errMsg);
      toast.error(errMsg);
      return false;
    }
    setSubmitValidationError(null);
    return true;
  };

  const handleRequestConfirm = () => {
    if (submitting) return;
    if (!validateBeforeSubmit()) return;
    setConfirmDialogOpen(true);
  };

  const handleSubmit = async () => {
    if (submitting) return;
    if (!validateBeforeSubmit() || !student) {
      setConfirmDialogOpen(false);
      return;
    }

    setSubmitting(true);
    try {
      const feeDetails: FeeDetailItem[] = billableLineItems.map(
        ({ type, amount, month, year, exam_id, exam_name, description }) => ({
          type,
          amount,
          ...(month !== undefined ? { month } : {}),
          ...(year !== undefined ? { year } : {}),
          ...(exam_id ? { exam_id } : {}),
          ...(exam_name ? { exam_name } : {}),
          ...(description ? { description } : {}),
        })
      );

      const resolvedClassName = getJoinedName(student.classes) || 'N/A';
      const resolvedSectionName = getJoinedName(student.sections) || '';

      const payload = {
        student_id: student.id,
        class_name: resolvedClassName,
        section: resolvedSectionName,
        fee_details: feeDetails,
        year: parseInt(paymentYear, 10),
        amount_paid: actualPaid,
        discount: numDiscount,
        fine: numFine,
        payment_method: paymentMethod,
        note: note.trim(),
      };

      const fingerprint = JSON.stringify(payload);
      const idempKey =
        pendingIdempRef.current?.fingerprint === fingerprint
          ? pendingIdempRef.current.key
          : generateIdempotencyKey('tuition_collect');
      pendingIdempRef.current = { fingerprint, key: idempKey };

      const res = await fetch('/api/finance/tuition/collect', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempKey,
        },
        body: JSON.stringify(payload),
      });
      let result: CollectPaymentApiResponse = {};
      try {
        result = (await res.json()) as CollectPaymentApiResponse;
      } catch {
        result = { success: false, error: `Server returned status ${res.status}` };
      }

      if (res.ok && result.success && result.data) {
        pendingIdempRef.current = null;
        toast.success("Payment recorded successfully.");

        const receiptFeeDetails =
          Array.isArray(result.data.fee_details) && result.data.fee_details.length > 0
            ? result.data.fee_details
            : feeDetails;

        const receiptData: TuitionReceiptData = {
          school: schoolInfo || {
            name: INSTITUTION_DEFAULTS.name,
            address: INSTITUTION_DEFAULTS.address,
            phone: '',
          },
          receipt_number: result.data.receipt_number,
          student: {
            name: student.name,
            class_name: resolvedClassName,
            section: resolvedSectionName,
            roll: student.roll || '',
            student_id: student.student_id || undefined,
          },
          fee_type: result.data.fee_type,
          fee_details: receiptFeeDetails,
          month_name:
            activeMonths.length > 0 ? getMonthName(parseInt(activeMonths[0], 10)) : undefined,
          year: parseInt(paymentYear, 10),
          amount_due: Number(result.data.amount_due),
          discount: Number(result.data.discount || 0),
          fine: Number(result.data.fine || 0),
          amount_paid: Number(result.data.amount_paid),
          payment_method: paymentMethod,
          payment_date: result.data.payment_date || new Date().toISOString(),
          collected_by: 'Accounts Office',
          status: result.data.status || 'completed',
          note: note.trim() || undefined,
          is_computer_generated: true,
        };

        // Reset form adjustments immediately before refreshing pastPayments so stale
        // arrears / discount / fine never persist when returning to the form.
        arrearsManualRef.current = false;
        setDiscount('');
        setAmountPaidStr('');
        setCashTenderedStr('');
        setNote('');
        setLateFineStr('');
        setSelectedExamForFee({});
        setConfirmDialogOpen(false);
        setLastReceipt(receiptData);
        setLastPrintedReceipt(receiptData);
        setReceiptMode('new');
        admitVerifySeqRef.current += 1;
        admitGenerateSeqRef.current += 1;
        setGeneratingAdmitExamId(null);
        const verifiedSettledExams = Array.isArray(result.settled_admit_card_exams)
          ? result.settled_admit_card_exams.filter(
              (item) =>
                item &&
                typeof item.exam_id === 'string' &&
                typeof item.exam_name === 'string' &&
                item.student_id === student.id
            )
          : [];
        setSettledAdmitCardExams(verifiedSettledExams);
        setAdmitCardPreview({ open: false, title: '', html: '' });
        setShowReceipt(true);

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
        if (res.status >= 400 && res.status < 500 && res.status !== 409) {
          pendingIdempRef.current = null;
        }
        setConfirmDialogOpen(false);
        toast.error(result.error || `Payment failed (${res.status})`);
      }
    } catch (err: unknown) {
      console.error('Submission error:', err);
      setConfirmDialogOpen(false);
      toast.error(
        err instanceof Error
          ? err.message
          : "Network or server error. Please verify payment history and try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  // ──────────────────────── Void Payment Action ────────────────────────
  const handleOpenVoidDialog = (payment: TuitionPaymentRow) => {
    setPaymentToVoid(payment);
    setVoidReason('');
    setVoidReasonError(null);
    setVoidDialogOpen(true);
  };

  const handleConfirmVoid = async () => {
    if (!paymentToVoid || !voidReason.trim() || voidReason.trim().length < 3) {
      const msg = 'Enter at least 3 characters to explain why this receipt is being voided.';
      setVoidReasonError(msg);
      toast.error(msg);
      document.getElementById('void-payment-reason')?.focus();
      return;
    }
    setVoidReasonError(null);

    setVoiding(true);
    try {
      const res = await fetch('/api/finance/tuition/void', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payment_id: paymentToVoid.id,
          reason: voidReason.trim(),
        }),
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
      school: lastReceipt.school || schoolInfo || undefined,
    });
    printHtmlDirectly(html);
  };

  const receiptStudentName = lastReceipt?.student?.name;
  const receiptYear = lastReceipt?.year;
  const activeStudentName = student?.name;

  const handlePrintAdmitCard = useCallback(
    async (target: SettledAdmitCardExam) => {
      if (!target.student_id || !target.exam_id) return;
      const genSeq = ++admitGenerateSeqRef.current;
      setGeneratingAdmitExamId(target.exam_id);
      const sessionYearStr =
        target.academic_year || (receiptYear ? String(receiptYear) : undefined);
      try {
        const res = await fetch('/api/exams/admit-cards/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            exam_id: target.exam_id,
            student_ids: [target.student_id],
            layout: 'single',
            ...(sessionYearStr && /^\d{4}$/.test(sessionYearStr)
              ? { academic_year: sessionYearStr }
              : {}),
          }),
        });
        const json = (await res.json()) as {
          success?: boolean;
          error?: string;
          data?: { html: string; exam_name?: string };
        };
        if (genSeq !== admitGenerateSeqRef.current) return;
        if (!res.ok || !json.success || !json.data?.html) {
          toast.error(json.error || 'Unable to generate admit card');
          return;
        }
        const studentLabel = receiptStudentName || activeStudentName || 'Student';
        const examLabel = json.data.exam_name || target.exam_name;
        setAdmitCardPreview({
          open: true,
          title: `Admit Card — ${studentLabel} (${examLabel})`,
          html: json.data.html,
        });
      } catch {
        if (genSeq === admitGenerateSeqRef.current) {
          toast.error('Network error while generating admit card');
        }
      } finally {
        if (genSeq === admitGenerateSeqRef.current) {
          setGeneratingAdmitExamId(null);
        }
      }
    },
    [receiptStudentName, receiptYear, activeStudentName]
  );

  const handleReprintLastReceipt = () => {
    if (!lastPrintedReceipt) return;
    const html = generateTuitionReceiptHtml(lastPrintedReceipt, {
      format: receiptFormat,
      school: lastPrintedReceipt.school || schoolInfo || undefined,
      isReprint: true,
    });
    printHtml(html);
  };

  const handleBackToForm = () => {
    setShowReceipt(false);
    admitVerifySeqRef.current += 1;
    admitGenerateSeqRef.current += 1;
    setGeneratingAdmitExamId(null);
    setSettledAdmitCardExams([]);
    setAdmitCardPreview({ open: false, title: '', html: '' });
    if (receiptMode === 'new') {
      setDiscount('');
      setAmountPaidStr('');
      setCashTenderedStr('');
      setNote('');
      setLateFineStr('');
      setSelectedExamForFee({});
      arrearsManualRef.current = false;
    }
  };

  const handleNewCollection = (skipFocus = false) => {
    setShowReceipt(false);
    setLastReceipt(null);
    setSearchId('');
    setSelectedStudentId('');
    setSearchMatches([]);
    resetBilling();
    if (!skipFocus) {
      setTimeout(() => searchInputRef.current?.focus(), 60);
    }
  };

  const sessionYearOptions = useMemo(() => {
    const years = new Set<number>();
    for (let y = currentYear + 1; y >= currentYear - 4; y--) {
      years.add(y);
    }
    const parsed = parseInt(paymentYear, 10);
    if (Number.isFinite(parsed) && parsed >= 2000 && parsed <= 2100) {
      years.add(parsed);
    }
    for (const p of pastPayments) {
      const y = Number(p.year);
      if (Number.isFinite(y) && y >= 2000 && y <= 2100) {
        years.add(y);
      }
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [currentYear, paymentYear, pastPayments]);

  // ═══════════════════════ RECEIPT VIEW ═══════════════════════
  if (showReceipt && lastReceipt) {
    const isVoidOrRefunded = lastReceipt.status === 'void' || lastReceipt.status === 'refunded';
    const eligibleSettledExams = isVoidOrRefunded ? [] : settledAdmitCardExams;
    const isGeneratingAdmitCard = generatingAdmitExamId !== null;

    return (
      <div className="space-y-6 max-w-4xl mx-auto pb-12">
        <div className="bg-card border border-border rounded-2xl p-4 space-y-3.5 shadow-[var(--shadow-card)]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-9 h-9 rounded-lg shrink-0 flex items-center justify-center font-semibold ${
                  isVoidOrRefunded
                    ? 'bg-[var(--danger-bg)] text-[var(--danger-text)]'
                    : 'bg-[var(--success-bg)] text-[var(--success-text)]'
                }`}
              >
                {isVoidOrRefunded ? (
                  <Ban size={18} strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <CheckCircle2 size={18} strokeWidth={1.75} aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="gw-display text-[22px] sm:text-[26px] leading-[1.15] text-foreground">
                    Receipt #{lastReceipt.receipt_number}
                  </h1>
                  {isVoidOrRefunded && (
                    <Badge
                      variant="outline"
                      className="bg-[var(--danger-bg)] text-[var(--danger-text)] border-[var(--danger-border)] text-[13px]"
                    >
                      {lastReceipt.status === 'void' ? 'Voided' : 'Refunded'}
                    </Badge>
                  )}
                </div>
                <p className="text-[13px] text-text-muted mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className="truncate max-w-full">{lastReceipt.student?.name}</span>
                  <span aria-hidden="true">·</span>
                  <span>Class: {lastReceipt.student?.class_name}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Paid:{' '}
                    <span className="font-medium text-foreground tabular-nums">
                      {formatTaka(lastReceipt.amount_paid)}
                    </span>
                  </span>
                </p>
              </div>
            </div>

            <div
              className="flex items-center bg-surface-sunken p-1 rounded-lg text-xs shrink-0 self-start sm:self-auto"
              role="group"
              aria-label="Receipt print format"
            >
              {(['standard', 'dual', 'pos'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setReceiptFormat(fmt)}
                  className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                    receiptFormat === fmt
                      ? 'bg-background text-foreground font-semibold'
                      : 'text-text-muted hover:text-foreground'
                  }`}
                >
                  {fmt === 'standard' ? 'Standard A4' : fmt === 'dual' ? 'Dual Copy' : 'POS Slip'}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-border flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                className="flex-auto sm:flex-none min-w-fit border-border bg-background hover:bg-surface-hover text-foreground"
                onClick={handleBackToForm}
              >
                Back to form
              </Button>
              <Button
                type="button"
                variant="outline"
                className="flex-auto sm:flex-none min-w-fit border-border bg-background hover:bg-surface-hover text-foreground"
                onClick={() => handleNewCollection()}
              >
                New collection
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                className="flex-auto sm:flex-none min-w-fit bg-primary text-primary-foreground hover:bg-primary-hover shadow-none px-4 gap-2"
                onClick={handlePrint}
              >
                <Printer className="size-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Print receipt</span>
              </Button>

              {eligibleSettledExams.length === 1 && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={isGeneratingAdmitCard}
                  onClick={() => void handlePrintAdmitCard(eligibleSettledExams[0])}
                  title={`Print admit card — ${eligibleSettledExams[0].exam_name}`}
                  aria-label={`Print admit card for ${eligibleSettledExams[0].exam_name}`}
                  className="flex-auto sm:flex-none min-w-fit gap-2 border-primary/40 bg-[var(--primary-pale)] text-foreground hover:bg-primary/15 hover:text-foreground dark:bg-primary/15 dark:border-primary/45 dark:text-foreground dark:hover:bg-primary/25 shadow-none px-4"
                >
                  {isGeneratingAdmitCard ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <IdCard className="size-4" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  <span>{isGeneratingAdmitCard ? 'Generating...' : 'Print admit card'}</span>
                </Button>
              )}

              {eligibleSettledExams.length > 1 && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isGeneratingAdmitCard}
                      aria-label="Print admit card for paid examinations"
                      className="flex-auto sm:flex-none min-w-fit gap-2 border-primary/40 bg-[var(--primary-pale)] text-foreground hover:bg-primary/15 hover:text-foreground dark:bg-primary/15 dark:border-primary/45 dark:text-foreground dark:hover:bg-primary/25 shadow-none px-4"
                    >
                      {isGeneratingAdmitCard ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <IdCard className="size-4" strokeWidth={1.75} aria-hidden="true" />
                      )}
                      <span>{isGeneratingAdmitCard ? 'Generating...' : 'Print admit card'}</span>
                      <ChevronDown className="size-4 opacity-75" strokeWidth={1.75} aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="min-w-[14rem]">
                    <DropdownMenuLabel>Paid examinations</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {eligibleSettledExams.map((exam) => (
                      <DropdownMenuItem
                        key={exam.exam_id}
                        disabled={isGeneratingAdmitCard}
                        onSelect={() => void handlePrintAdmitCard(exam)}
                      >
                        <IdCard className="size-4" strokeWidth={1.75} aria-hidden="true" />
                        <span className="truncate">{exam.exam_name}</span>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}

              <Button
                type="button"
                variant="secondary"
                className="flex-auto sm:flex-none min-w-fit shadow-none px-4 gap-2"
                onClick={() => {
                  handlePrint();
                  handleNewCollection(true);
                }}
              >
                <Printer className="size-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Print &amp; collect next</span>
              </Button>
            </div>
          </div>
        </div>

        <div className="bg-surface-sunken p-4 sm:p-8 rounded-lg flex justify-center">
          <PrintReceipt data={lastReceipt} format={receiptFormat} className="w-full max-w-3xl" />
        </div>

        <PrintPreviewModal
          open={admitCardPreview.open}
          onOpenChange={(open) => setAdmitCardPreview((prev) => ({ ...prev, open }))}
          title={admitCardPreview.title}
          html={admitCardPreview.html}
          landscape={false}
        />
      </div>
    );
  }

  // ═══════════════════════ MAIN FORM ═══════════════════════
  const hasMonthlyFeeSelected = activeFees.some((f) => isMonthlyFee(f.type));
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
              Reprint last (#{lastPrintedReceipt.receipt_number})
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
            className="min-h-11 sm:min-h-9 shrink-0"
          >
            Retry
          </Button>
        </div>
      )}

      {/* ─── Fast Student Finder Bar ─── */}
      <div className="bg-card rounded-2xl border border-border p-5 space-y-4">
        <div className="flex flex-wrap gap-3 items-end">
          <div className="flex-1 min-w-[140px]">
            <Label
              htmlFor="collect-class-select"
              className="block text-[13px] text-text-muted font-semibold mb-1.5 px-0.5"
            >
              Class
            </Label>
            <Select value={selectedClassId} onValueChange={(v) => void handleClassChange(v)}>
              <SelectTrigger id="collect-class-select" aria-label="Select Class" className="w-full text-sm">
                <SelectValue placeholder="Select Class" />
              </SelectTrigger>
              <SelectContent>
                {classes.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex-1 min-w-[140px]">
            <Label
              htmlFor="collect-section-select"
              className="block text-[13px] text-text-muted font-semibold mb-1.5 px-0.5"
            >
              Section
            </Label>
            <Select
              value={selectedSectionId}
              onValueChange={(v) => void handleSectionChange(v)}
              disabled={!selectedClassId}
            >
              <SelectTrigger id="collect-section-select" aria-label="Select Section" className="w-full text-sm">
                <SelectValue placeholder="Select Section" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Sections</SelectItem>
                {sections.length === 0 ? (
                  <SelectItem value="none">No Sections</SelectItem>
                ) : (
                  sections.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>

          <div className="flex-[1.3] min-w-[200px]">
            <div className="flex items-center justify-between mb-1.5 px-0.5">
              <Label htmlFor="collect-student-select" className="text-[13px] text-text-muted font-semibold">
                Student
              </Label>
              {studentsList.length > 0 && (
                <span className="text-[13px] font-mono text-text-muted tabular-nums">
                  {studentsList.length}
                </span>
              )}
            </div>
            <Select
              value={selectedStudentId}
              onValueChange={handleStudentDropdownChange}
              disabled={studentsList.length === 0}
            >
              <SelectTrigger id="collect-student-select" aria-label="Select Student" className="w-full text-sm">
                <SelectValue placeholder="Select Student" />
              </SelectTrigger>
              <SelectContent>
                {studentsList.map((st) => (
                  <SelectItem key={st.id} value={st.id}>
                    {st.name} (Roll: {st.roll})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="hidden xl:flex h-9 items-center px-1 font-semibold text-text-muted text-xs">
            OR
          </div>

          <div className="flex-[1.7] min-w-[260px]">
            <Label
              htmlFor="collect-student-search"
              className="block text-[13px] text-text-muted font-semibold mb-1.5 px-0.5"
            >
              Quick search (ID, roll, or name)
            </Label>
            <form onSubmit={handleSearch} className="flex gap-2">
              <Input
                ref={searchInputRef}
                id="collect-student-search"
                name="student_search"
                aria-label="Search student by ID, roll, or name"
                placeholder="Name, roll, or ID"
                value={searchId}
                onChange={(e) => setSearchId(e.target.value)}
                className="flex-1 min-w-[195px] font-medium px-3 text-sm"
              />
              <Button type="submit" disabled={searching} className="px-4 shrink-0" aria-label="Search student">
                {searching ? (
                  <Loader2 size={16} strokeWidth={1.75} className="animate-spin" />
                ) : (
                  <Search size={16} strokeWidth={1.75} />
                )}
              </Button>
            </form>
          </div>
        </div>

        {/* Live Search Matches Dropdown Panel */}
        {searchMatches.length > 0 && (
          <div
            role="region"
            aria-label="Matching students"
            className="rounded-lg border border-border bg-surface-sunken p-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2 px-1">
              <p className="text-xs font-semibold text-foreground">
                {searchMatches.length === 1
                  ? '1 matching student — click to load:'
                  : `${searchMatches.length} matching students — select one:`}
              </p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSearchMatches([])}
                className="min-h-11 sm:min-h-9 px-2.5 text-text-muted hover:text-foreground gap-1 shrink-0"
              >
                <X size={13} aria-hidden="true" />
                Close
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
                    className="w-full text-left rounded-xl border border-border bg-card px-3.5 py-2.5 transition-colors hover:border-primary hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-foreground truncate">
                        {match.name}
                      </span>
                      <span className="text-[13px] font-mono font-semibold text-foreground bg-surface-sunken px-2 py-0.5 rounded shrink-0 tabular-nums">
                        Roll: {match.roll || 'N/A'}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-text-muted">
                      <span>
                        {matchClass}
                        {matchSection ? ` • ${matchSection}` : ''}
                      </span>
                      {match.student_id && <span className="font-mono">ID: {match.student_id}</span>}
                      {match.father_name && <span>Father: {match.father_name}</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* ─── Main Counter Workspace ─── */}
      {!student ? (
        <EmptyState
          icons={[Receipt, Search, UserCircle]}
          title="Select a student to collect fees"
          description="Select a class and student above, or search by name, roll number, or student ID to load their fee schedule and payment history."
          action={{
            label: "Focus student search",
            icon: Search,
            onClick: () => searchInputRef.current?.focus(),
          }}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Student Account & History */}
          <div className="lg:col-span-4 space-y-4">
            <Card className="border border-border bg-card">
              <CardHeader className="pb-3 flex flex-row items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 bg-surface-sunken rounded-full flex items-center justify-center shrink-0">
                    <UserCircle className="w-6 h-6 text-muted-foreground" strokeWidth={1.5} />
                  </div>
                  <div className="min-w-0">
                    <CardTitle className="text-base font-semibold text-foreground tracking-tight truncate">
                      {student.name}
                    </CardTitle>
                    <p className="text-xs text-text-muted truncate">
                      {getJoinedName(student.classes)}
                      {getJoinedName(student.sections)
                        ? ` • ${getJoinedName(student.sections)}`
                        : ''}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleNewCollection()}
                  className="min-h-11 sm:min-h-9 px-2.5 text-xs text-text-muted hover:text-foreground shrink-0"
                >
                  Change
                </Button>
              </CardHeader>
              <CardContent className="space-y-3 pt-0">
                <div className="grid grid-cols-2 gap-2.5 rounded-lg bg-surface-sunken p-3 text-xs">
                  <div>
                    <p className="text-text-muted font-medium">Roll number</p>
                    <p className="font-mono font-semibold text-foreground mt-0.5 tabular-nums">
                      {student.roll || '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-text-muted font-medium">Student ID</p>
                    <p className="font-mono font-semibold text-foreground mt-0.5 truncate">
                      {student.student_id || '—'}
                    </p>
                  </div>
                  {student.father_name && (
                    <div className="col-span-2 pt-1.5 border-t border-border">
                      <p className="text-text-muted font-medium">Guardian / father</p>
                      <p className="font-medium text-foreground mt-0.5 truncate">
                        {student.father_name}
                      </p>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Payment Health & History */}
            <Card className="border border-border bg-card">
              <CardContent className="pt-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[14px] font-semibold text-foreground flex items-center gap-1.5">
                    <WarningCircle size={14} strokeWidth={1.75} className="text-[var(--warning-text)]" />
                    Account status ({paymentYear})
                  </h2>
                  {cumulativeUnpaidSummary && cumulativeUnpaidSummary.outstanding > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handlePrintDemandInvoice}
                      className="min-h-11 sm:min-h-9 px-2.5 text-xs gap-1"
                    >
                      <FileText size={12} />
                      Fee invoice
                    </Button>
                  )}
                </div>

                {(() => {
                  const summaryOutstanding = cumulativeUnpaidSummary
                    ? cumulativeUnpaidSummary.outstanding
                    : totalArrears;
                  const unpaidMonthsCount = cumulativeUnpaidSummary?.unpaid_months?.length ?? 0;
                  const hasOutstanding = summaryOutstanding > 0;
                  const labelText =
                    totalArrears > 0 && unpaidMonthsCount > 0
                      ? `${unpaidMonthsCount} unpaid mo + arrears`
                      : totalArrears > 0
                        ? 'Outstanding Arrears'
                        : unpaidMonthsCount > 0
                          ? `Unpaid Dues (${unpaidMonthsCount} mo)`
                          : 'Account Clear';
                  return (
                    <div
                      className={`rounded-lg p-3.5 flex justify-between items-center gap-3 ${
                        hasOutstanding
                          ? 'bg-[var(--danger-bg)] border border-[var(--danger-border)]'
                          : 'bg-[var(--success-bg)] border border-[var(--success-border)]'
                      }`}
                    >
                      <span
                        className={`text-sm font-semibold tracking-tight min-w-0 ${
                          hasOutstanding
                            ? 'text-[var(--danger-text)]'
                            : 'text-[var(--success-text)]'
                        }`}
                      >
                        {labelText}
                      </span>
                      <span
                        className={`text-lg font-semibold font-mono tracking-tight tabular-nums shrink-0 text-right ${
                          hasOutstanding
                            ? 'text-[var(--danger-text)]'
                            : 'text-[var(--success-text)]'
                        }`}
                      >
                        {formatTaka(summaryOutstanding)}
                      </span>
                    </div>
                  );
                })()}

                {paidMonths.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground mb-2">
                      Cleared months ({paidMonths.length}/12)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {[...paidMonths]
                        .sort((a, b) => a - b)
                        .map((m) => (
                          <Badge
                            key={m}
                            className="bg-[var(--success-bg)] text-[var(--success-text)] border border-[var(--success-border)] text-xs px-2 py-0.5"
                          >
                            <CheckCircle2 size={11} strokeWidth={2} className="mr-1" />
                            {getMonthName(m).slice(0, 3)}
                          </Badge>
                        ))}
                    </div>
                  </div>
                )}

                {Object.keys(partiallyPaidMonths).length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-[var(--warning-text)] mb-2">
                      Partially paid months
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {Object.entries(partiallyPaidMonths).map(([mStr, info]) => {
                        const mNum = parseInt(mStr, 10);
                        return (
                          <Badge
                            key={mStr}
                            variant="outline"
                            className="bg-[var(--warning-bg)] text-[var(--warning-text)] border-[var(--warning-border)] text-xs px-2 py-0.5 tabular-nums"
                          >
                            {getMonthName(mNum).slice(0, 3)} • Due: {formatTaka(info.remaining)}
                          </Badge>
                        );
                      })}
                    </div>
                  </div>
                )}

                {pastPayments.length > 0 && (
                  <div className="space-y-2 pt-3 border-t border-border">
                    <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                      <ClockCounterClockwise size={13} strokeWidth={1.75} />
                      Receipt history ({pastPayments.length})
                    </p>
                    <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
                      {pastPayments.map((p) => {
                        const isVoid = isPaymentVoid(p);
                        const net =
                          Number(p.amount_due) + Number(p.fine || 0) - Number(p.discount || 0);
                        const remaining = roundCurrency(net - Number(p.amount_paid));

                        return (
                          <div
                            key={p.id || p.receipt_number}
                            className={`p-3 rounded-lg border text-xs ${
                              isVoid
                                ? 'bg-surface-sunken border-dashed border-[var(--danger-border)] opacity-60'
                                : 'bg-surface-sunken border-border'
                            }`}
                          >
                            <div className="flex justify-between items-start gap-3">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <p className="font-semibold text-foreground">
                                    {formatDhakaDate(p.payment_date)}
                                  </p>
                                  {isVoid && (
                                    <Badge
                                      variant="outline"
                                      className="bg-[var(--danger-bg)] text-[var(--danger-text)] border-[var(--danger-border)] text-xs font-semibold px-1.5 h-5"
                                    >
                                      Voided
                                    </Badge>
                                  )}
                                </div>
                                <p className="text-xs text-muted-foreground font-mono mt-0.5">
                                  {p.receipt_number}
                                </p>
                              </div>
                              <div className="text-right shrink-0">
                                <p
                                  className={`font-mono font-semibold text-sm tabular-nums ${
                                    isVoid
                                      ? 'line-through text-muted-foreground'
                                      : 'text-foreground'
                                  }`}
                                >
                                  {formatTaka(p.amount_paid)}
                                </p>
                                {!isVoid && remaining > 0 && (
                                  <p className="text-xs text-[var(--danger-text)] font-semibold tabular-nums">
                                    Due: {formatTaka(remaining)}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="mt-2.5 pt-2 border-t border-border flex items-center justify-between gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => handleViewReceipt(p)}
                                className="min-h-11 sm:min-h-9 px-2.5 text-xs text-foreground hover:bg-surface-hover border-border shadow-none"
                              >
                                <Printer size={12} className="mr-1" /> Receipt
                              </Button>

                              {!isVoid && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleOpenVoidDialog(p)}
                                  className="min-h-11 sm:min-h-9 px-2.5 text-xs text-[var(--danger-text)] hover:bg-[var(--danger-bg)]"
                                >
                                  <Ban size={12} className="mr-1" /> Void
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

          {/* Right: Billing & POS Checkout */}
          <div className="lg:col-span-8">
            <Card className="border border-border bg-card">
              <CardHeader className="border-b border-border pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  <CardTitle className="flex items-center gap-2 text-base font-semibold text-foreground tracking-tight">
                    <Receipt size={18} strokeWidth={1.75} className="text-primary" />
                    Billing &amp; checkout
                  </CardTitle>
                  <Popover>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        aria-label="How arrears and fee allocation work"
                        className="inline-flex size-8 sm:size-7 items-center justify-center rounded-md text-text-muted hover:text-foreground hover:bg-surface-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                      >
                        <Info className="size-4" aria-hidden="true" />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-80 space-y-2 text-xs leading-relaxed">
                      <p className="font-semibold text-foreground text-[13px]">
                        How arrears &amp; fee allocation work
                      </p>
                      <ul className="space-y-1.5 text-text-secondary list-disc pl-4">
                        <li>
                          <strong className="text-foreground">Partial payments:</strong> Collecting less than net payable records the unpaid balance on the student&apos;s account as arrears.
                        </li>
                        <li>
                          <strong className="text-foreground">Arrears settlement:</strong> Previous unpaid balances are auto-filled under Arrears and can be collected alone or alongside current fees.
                        </li>
                        <li>
                          <strong className="text-foreground">Admit card unlock:</strong> Once an exam fee is settled in full with zero remaining due, the student&apos;s admit card unlocks for printing right on the receipt screen.
                        </li>
                      </ul>
                    </PopoverContent>
                  </Popover>
                </div>
                <div className="flex items-center gap-2">
                  <Label
                    htmlFor="collect-payment-year"
                    className="text-xs text-text-muted font-semibold whitespace-nowrap"
                  >
                    Session
                  </Label>
                  <Select
                    value={paymentYear}
                    onValueChange={(v) => {
                      arrearsManualRef.current = false;
                      setPaymentYear(v);
                    }}
                  >
                    <SelectTrigger
                      id="collect-payment-year"
                      aria-label="Academic session year"
                      className="h-9 text-sm font-semibold w-28 tabular-nums"
                    >
                      <SelectValue placeholder="Year" />
                    </SelectTrigger>
                    <SelectContent>
                      {sessionYearOptions.map((yr) => (
                        <SelectItem key={yr} value={String(yr)}>
                          {yr}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </CardHeader>

              {usingDefaultFees && (
                <div className="mx-6 mt-4 rounded-lg border border-[var(--warning-border)] bg-[var(--warning-bg)] px-3.5 py-2.5 text-xs text-[var(--warning-text)] flex items-center justify-between gap-2 flex-wrap">
                  <span>
                    No active Fee Structure found for {getJoinedName(student.classes) || 'this class'} ({paymentYear}). Showing editable fallback amounts.
                  </span>
                  <Link
                    href="/finance/fee-structure"
                    className="font-semibold underline underline-offset-2 hover:opacity-80 shrink-0"
                  >
                    Configure Fee Structure
                  </Link>
                </div>
              )}

              <CardContent className="pt-5 grid grid-cols-1 md:grid-cols-12 gap-6">
                {/* Column 1: Months & Fee Heads */}
                <div className="md:col-span-7 space-y-5">
                  {/* Month Grid with Quick-Select Bar */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        id="collect-months-label"
                        className="text-xs font-semibold text-foreground"
                      >
                        Billing months ({activeMonths.length} selected)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={handleSelectUnpaidUpToCurrent}
                          className="min-h-11 sm:min-h-9 px-2.5 text-xs font-medium"
                        >
                          All unpaid
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setPaymentMonths([])}
                          disabled={activeMonths.length === 0}
                          className="min-h-11 sm:min-h-9 px-2.5 text-xs text-text-muted"
                        >
                          Clear
                        </Button>
                      </div>
                    </div>

                    <div
                      role="group"
                      aria-labelledby="collect-months-label"
                      className="grid grid-cols-3 sm:grid-cols-6 gap-1.5"
                    >
                      {Array.from({ length: 12 }).map((_, i) => {
                        const mNum = i + 1;
                        const mStr = mNum.toString();
                        const monthShort = new Date(2000, i).toLocaleString('en-US', {
                          month: 'short',
                        });
                        const isPaid = paidMonths.includes(mNum);
                        const partialInfo = partiallyPaidMonths[mNum];
                        const isSelected = paymentMonths.includes(mStr) && !isPaid;
                        return (
                          <button
                            key={mStr}
                            type="button"
                            disabled={isPaid}
                            aria-label={
                              isPaid
                                ? `${monthShort} — Paid`
                                : partialInfo
                                  ? `${monthShort} — Due ${formatTaka(partialInfo.remaining)}${isSelected ? ', selected' : ''}`
                                  : isSelected
                                    ? `${monthShort} — Selected`
                                    : monthShort
                            }
                            aria-pressed={!isPaid ? isSelected : undefined}
                            onClick={() => {
                              if (isPaid) return;
                              if (isSelected) {
                                setPaymentMonths((prev) => prev.filter((m) => m !== mStr));
                              } else {
                                setPaymentMonths((prev) =>
                                  [...prev, mStr].sort(
                                    (a, b) => parseInt(a, 10) - parseInt(b, 10)
                                  )
                                );
                              }
                            }}
                            className={`min-h-11 px-1 py-1.5 text-xs font-semibold rounded-lg transition-colors flex flex-col items-center justify-center leading-tight ${
                              isPaid
                                ? 'bg-[var(--success-bg)] text-[var(--success-text)] border border-[var(--success-border)] cursor-not-allowed'
                                : isSelected
                                  ? 'bg-primary text-primary-foreground border border-primary'
                                  : partialInfo
                                    ? 'bg-[var(--warning-bg)] text-[var(--warning-text)] border border-[var(--warning-border)] hover:opacity-90'
                                    : 'bg-surface-sunken text-foreground border border-border/60 hover:bg-surface-hover'
                            }`}
                          >
                            <span className="inline-flex items-center gap-1">
                              <span>{monthShort}</span>
                              {isPaid && <Check className="size-3 shrink-0" strokeWidth={2.5} aria-hidden="true" />}
                            </span>
                            {partialInfo && !isPaid && (
                              <span
                                className={`text-xs font-mono tabular-nums mt-0.5 ${
                                  isSelected ? 'text-primary-foreground/90' : 'text-[var(--warning-text)]'
                                }`}
                              >
                                Due Tk {partialInfo.remaining}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Fee Heads Selection */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-foreground">Fee heads</span>
                      {!usingDefaultFees && (
                        <span className="text-[13px] text-text-muted inline-flex items-center gap-1">
                          <Lock size={11} aria-hidden="true" />
                          Rates locked to fee structure
                        </span>
                      )}
                    </div>

                    {fees.length > 0 &&
                      fees.some((f) => !isMonthlyFee(f.type) && !isPerExamFee(f.type) && f.type.toLowerCase().trim() !== 'other') &&
                      fees
                        .filter((f) => !isMonthlyFee(f.type) && !isPerExamFee(f.type) && f.type.toLowerCase().trim() !== 'other')
                        .every((f) => paidYearlyFees.includes(f.type.toLowerCase().trim())) && (
                        <div className="flex items-center gap-2 p-2.5 bg-surface-sunken text-muted-foreground rounded-lg text-xs">
                          <CheckCircle2 className="size-4 text-[var(--success-text)] shrink-0" />
                          <span>Annual session fees for {paymentYear} are cleared.</span>
                        </div>
                      )}

                    <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                      {fees.map((fee, idx) => {
                        const normalizedType = fee.type.toLowerCase().trim();
                        const monthly = isMonthlyFee(fee.type);
                        const perExam = isPerExamFee(fee.type);
                        const relevantExams = perExam
                          ? examList.filter((e) => {
                              if (fee.type === 'mct_exam') return e.exam_type === 'mct';
                              if (fee.type === 'semester_exam') return e.exam_type === 'semester';
                              return e.exam_type === 'mct' || e.exam_type === 'semester';
                            })
                          : [];
                        const allRelevantExamsPaid =
                          perExam &&
                          relevantExams.length > 0 &&
                          relevantExams.every((e) =>
                            paidExamFees.includes(`${normalizedType}__${e.name.toLowerCase().trim()}`)
                          );
                        const allTuitionMonthsPaid =
                          isTuitionFeeType(normalizedType) && paidMonths.length >= 12;
                        const locked =
                          allTuitionMonthsPaid ||
                          allRelevantExamsPaid ||
                          (!monthly &&
                            !perExam &&
                            normalizedType !== 'other' &&
                            paidYearlyFees.includes(normalizedType));
                        const feeSlug = (fee.type || `fee-${idx}`)
                          .toLowerCase()
                          .replace(/[^a-z0-9_-]/g, '-');
                        const checkboxId = `fee-check-${feeSlug}-${idx}`;
                        const amountInputId = `fee-amount-${feeSlug}-${idx}`;
                        const isRateLocked = fee.fromStructure && normalizedType !== 'other';

                        return (
                          <div key={`${fee.type}-${idx}`} className="space-y-1.5">
                            <div
                              className={`flex items-center gap-3 p-3 rounded-lg border transition-colors ${
                                locked
                                  ? 'opacity-55 cursor-not-allowed bg-surface-sunken border-transparent'
                                  : fee.selected
                                    ? 'bg-surface-sunken border-primary'
                                    : 'bg-surface-sunken/70 border-border/60 hover:bg-surface-hover'
                              }`}
                            >
                              <label
                                htmlFor={checkboxId}
                                className={`flex items-center gap-3 flex-1 min-w-0 ${
                                  locked ? 'cursor-not-allowed' : 'cursor-pointer'
                                }`}
                              >
                                <Checkbox
                                  id={checkboxId}
                                  disabled={locked}
                                  checked={fee.selected || locked}
                                  onCheckedChange={() => !locked && toggleFee(idx)}
                                  className="border-border data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                                />
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-semibold text-foreground flex items-center gap-1.5 flex-wrap">
                                    <span className="truncate">{fee.label}</span>
                                    {locked && (
                                      <Badge
                                        variant="outline"
                                        className="bg-[var(--success-bg)] text-[var(--success-text)] border-[var(--success-border)] text-xs px-1.5 h-5"
                                      >
                                        Paid
                                      </Badge>
                                    )}
                                    {monthly && (
                                      <Badge variant="outline" className="text-xs px-1.5 h-5">
                                        Monthly
                                      </Badge>
                                    )}
                                    {perExam && (
                                      <Badge variant="outline" className="text-xs px-1.5 h-5">
                                        Per exam
                                      </Badge>
                                    )}
                                  </p>
                                </div>
                              </label>

                              {isRateLocked ? (
                                <span
                                  title="Scheduled rate from Fee Structure. Use Authorized Discount for fee waivers."
                                  className="inline-flex items-center gap-1 font-mono font-semibold text-sm text-foreground tabular-nums bg-card border border-border rounded-md px-2.5 h-8 shrink-0"
                                >
                                  {formatTaka(fee.amount)}
                                </span>
                              ) : (
                                <Input
                                  id={amountInputId}
                                  name={amountInputId}
                                  aria-label={`${fee.label} amount in BDT`}
                                  type="number"
                                  min="0"
                                  inputMode="decimal"
                                  value={fee.amount}
                                  onChange={(e) => handleAmountChange(idx, e.target.value)}
                                  disabled={!fee.selected || locked}
                                  className="w-24 h-8 border text-right tabular-nums text-sm px-2 font-mono font-semibold text-foreground"
                                />
                              )}
                            </div>

                            {perExam && fee.selected && !locked && (
                              <div className="ml-8 mr-1 mt-1.5 space-y-1 border-l-2 border-border pl-3 py-1">
                                {relevantExams.map((exam) => {
                                  const examKey = `${normalizedType}__${exam.name.toLowerCase().trim()}`;
                                  const isPaidExam = paidExamFees.includes(examKey);
                                  const selectedExams = selectedExamForFee[fee.type] || [];
                                  const isSelected = selectedExams.includes(exam.id);
                                  const examCheckboxId = `exam-check-${feeSlug}-${exam.id}`;

                                  return (
                                    <label
                                      key={exam.id}
                                      htmlFor={examCheckboxId}
                                      className={`flex items-center gap-2 p-1.5 rounded-md text-xs transition-colors ${
                                        isPaidExam
                                          ? 'opacity-50 cursor-not-allowed bg-surface-sunken'
                                          : isSelected
                                            ? 'bg-primary/10 cursor-pointer'
                                            : 'hover:bg-surface-hover cursor-pointer'
                                      }`}
                                    >
                                      <Checkbox
                                        id={examCheckboxId}
                                        disabled={isPaidExam}
                                        checked={isSelected || isPaidExam}
                                        onCheckedChange={(checked) => {
                                          setSelectedExamForFee((prev) => {
                                            const curr = prev[fee.type] || [];
                                            if (checked) {
                                              return { ...prev, [fee.type]: [...curr, exam.id] };
                                            }
                                            return {
                                              ...prev,
                                              [fee.type]: curr.filter((id) => id !== exam.id),
                                            };
                                          });
                                        }}
                                        className="h-4 w-4 border-border data-[state=checked]:bg-primary"
                                      />
                                      <span className="font-semibold text-foreground">
                                        {exam.name}
                                        {isPaidExam && (
                                          <Badge className="ml-1.5 bg-[var(--success-bg)] text-[var(--success-text)] border-0 text-xs px-1.5 h-5">
                                            Paid
                                          </Badge>
                                        )}
                                      </span>
                                    </label>
                                  );
                                })}
                                {relevantExams.length === 0 && (
                                  <p className="text-xs text-text-muted">No matching exams found.</p>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                      {fees.length === 0 && (
                        <p className="text-xs text-center text-text-muted py-10">
                          No fee structures configured.
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Column 2: Sticky Invoice Summary & POS Payment */}
                <div className="md:col-span-5 space-y-4">
                  <div className="rounded-xl border border-border bg-surface-sunken/70 p-4 space-y-3.5">
                    <div className="flex items-center justify-between pb-2 border-b border-border">
                      <span className="text-xs font-semibold text-foreground">Invoice summary</span>
                      <span className="text-xs font-mono text-text-muted tabular-nums">
                        {billableLineItems.length}{' '}
                        {billableLineItems.length === 1 ? 'item' : 'items'}
                      </span>
                    </div>

                    {/* Live Line-Item Breakdown */}
                    {billableLineItems.length > 0 ? (
                      <div className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5 text-xs">
                        {billableLineItems.map((item, i) => (
                          <div
                            key={`${item.type}-${item.month ?? item.exam_name ?? i}`}
                            className="flex items-baseline justify-between gap-2"
                          >
                            <span className="text-text-secondary truncate">
                              {item.displayLabel}
                            </span>
                            <span className="font-mono font-medium text-foreground tabular-nums shrink-0">
                              {formatTaka(item.amount)}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-text-muted py-1">
                        Select months or fee items on the left to build the invoice.
                      </p>
                    )}

                    {/* Adjustments */}
                    <div className="space-y-2.5 pt-2.5 border-t border-border text-xs">
                      <div className="flex justify-between items-center gap-2">
                        <div className="min-w-0">
                          <Label
                            htmlFor="collect-arrears-amount"
                            className="text-xs font-semibold text-[var(--danger-text)] cursor-pointer"
                          >
                            Arrears
                          </Label>
                          {totalArrears > 0 && (
                            <span className="block text-[13px] text-[var(--danger-text)] tabular-nums">
                              Due: {formatTaka(totalArrears)}
                            </span>
                          )}
                        </div>
                        <Input
                          id="collect-arrears-amount"
                          name="arrears_amount"
                          type="number"
                          inputMode="decimal"
                          min="0"
                          className="w-24 h-8 shrink-0 text-sm text-right tabular-nums font-mono font-semibold"
                          value={arrearsToPayStr}
                          onChange={(e) => {
                            const cleaned = sanitizeNonNegativeInput(e.target.value);
                            if (cleaned !== null) {
                              arrearsManualRef.current = true;
                              setArrearsToPayStr(cleaned);
                            }
                          }}
                          placeholder="0"
                        />
                      </div>

                      <div className="flex justify-between items-center gap-2">
                        <Label
                          htmlFor="collect-discount-amount"
                          className="text-xs font-semibold text-muted-foreground cursor-pointer"
                        >
                          Authorized discount
                        </Label>
                        <Input
                          id="collect-discount-amount"
                          name="discount_amount"
                          type="number"
                          inputMode="decimal"
                          min="0"
                          className={`w-24 h-8 shrink-0 text-sm text-right tabular-nums font-mono font-semibold ${
                            discountExceedsGross ? 'border-destructive text-destructive' : ''
                          }`}
                          value={discount}
                          onChange={(e) => {
                            const cleaned = sanitizeNonNegativeInput(e.target.value);
                            if (cleaned !== null) setDiscount(cleaned);
                          }}
                          placeholder="0"
                        />
                      </div>

                      <div className="flex justify-between items-center gap-2">
                        <Label
                          htmlFor="collect-late-fine"
                          className="text-xs font-semibold text-muted-foreground cursor-pointer"
                        >
                          Late fine
                        </Label>
                        <Input
                          id="collect-late-fine"
                          name="late_fine"
                          type="number"
                          inputMode="decimal"
                          min="0"
                          className="w-24 h-8 shrink-0 text-sm text-right tabular-nums font-mono font-semibold"
                          value={lateFineStr}
                          onChange={(e) => {
                            const cleaned = sanitizeNonNegativeInput(e.target.value);
                            if (cleaned !== null) setLateFineStr(cleaned);
                          }}
                          placeholder="0"
                        />
                      </div>
                    </div>

                    {/* Net Payable */}
                    <div className="flex justify-between items-baseline gap-2 pt-3 border-t border-border">
                      <span className="text-sm font-semibold text-foreground">Net payable</span>
                      <span className="font-mono font-semibold text-xl text-foreground tabular-nums">
                        {formatTaka(netPayable)}
                      </span>
                    </div>

                    {/* Amount Being Paid + Full/Partial Toggle */}
                    <div className="space-y-1.5 pt-2 border-t border-border">
                      <div className="flex items-center justify-between gap-2">
                        <Label htmlFor="amount-being-paid" className="text-xs font-semibold text-foreground">
                          Amount collecting (BDT)
                        </Label>
                        {amountPaidStr !== '' && (
                          <button
                            type="button"
                            onClick={() => setAmountPaidStr('')}
                            className="text-xs font-semibold text-primary hover:underline"
                          >
                            Reset to full ({formatTaka(netPayable)})
                          </button>
                        )}
                      </div>
                      <Input
                        id="amount-being-paid"
                        name="amount_being_paid"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        max={netPayable}
                        className={`w-full font-mono font-semibold text-lg text-right tabular-nums ${
                          isOverpayment ? 'border-destructive text-destructive' : 'text-foreground'
                        }`}
                        value={amountPaidStr}
                        onChange={(e) => {
                          const cleaned = sanitizeNonNegativeInput(e.target.value);
                          if (cleaned !== null) setAmountPaidStr(cleaned);
                        }}
                        placeholder={netPayable.toString()}
                      />
                      {isOverpayment && (
                        <p className="text-xs text-[var(--danger-text)] font-medium">
                          Cannot exceed Net Payable ({formatTaka(netPayable)}).
                        </p>
                      )}
                      {discountExceedsGross && (
                        <p className="text-xs text-[var(--danger-text)] font-medium">
                          Discount cannot exceed total fees ({formatTaka(grossPayable)}).
                        </p>
                      )}
                      {!discountExceedsGross && grossPayable > 0 && netPayable === 0 && (
                        <p className="text-xs text-[var(--warning-text)] font-medium">
                          Net payable is BDT 0. Cash receipts require at least BDT 1 collected.
                        </p>
                      )}
                    </div>

                    {remainingDue > 0 && !isOverpayment && (
                      <div className="flex justify-between items-center gap-2 pt-2 border-t border-dashed border-[var(--danger-border)]">
                        <span className="text-xs font-semibold text-[var(--danger-text)]">
                          Remaining Due After Payment
                        </span>
                        <span className="text-base font-semibold text-[var(--danger-text)] font-mono tabular-nums">
                          {formatTaka(remainingDue)}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Segmented Payment Method Selector */}
                  <div className="space-y-3">
                    <span className="block text-xs font-semibold text-text-muted">
                      Payment method
                    </span>
                    <div
                      role="radiogroup"
                      aria-label="Payment method"
                      className="grid grid-cols-3 gap-1.5"
                    >
                      {PAYMENT_METHOD_OPTIONS.map((opt) => {
                        const Icon = opt.icon;
                        const active = paymentMethod === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => {
                              setPaymentMethod(opt.value);
                              if (opt.value !== 'cash') setCashTenderedStr('');
                            }}
                            className={`flex flex-col items-center justify-center gap-1 rounded-lg border py-2.5 px-2 text-xs font-semibold transition-colors ${
                              active
                                ? 'border-primary bg-primary/10 text-primary'
                                : 'border-border bg-card text-text-secondary hover:bg-surface-hover'
                            }`}
                          >
                            <Icon size={15} strokeWidth={1.75} aria-hidden="true" />
                            <span>{opt.shortLabel}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Optional Cash Change Calculator */}
                    {paymentMethod === 'cash' && actualPaid > 0 && (
                      <div className="rounded-lg border border-border bg-card p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <Label
                            htmlFor="cash-tendered-input"
                            className="text-xs font-semibold text-text-muted flex items-center gap-1.5"
                          >
                            <Calculator size={13} aria-hidden="true" />
                            Cash received (optional)
                          </Label>
                          <Input
                            id="cash-tendered-input"
                            type="number"
                            min="0"
                            inputMode="decimal"
                            placeholder={String(actualPaid)}
                            value={cashTenderedStr}
                            onChange={(e) => {
                              const cleaned = sanitizeNonNegativeInput(e.target.value);
                              if (cleaned !== null) setCashTenderedStr(cleaned);
                            }}
                            className="w-28 h-8 text-right font-mono text-sm tabular-nums"
                          />
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {[actualPaid, 500, 1000, 2000, 5000]
                            .filter((v, idx, arr) => v >= actualPaid && arr.indexOf(v) === idx)
                            .slice(0, 4)
                            .map((val) => (
                              <button
                                key={val}
                                type="button"
                                onClick={() => setCashTenderedStr(String(val))}
                                className="min-h-11 sm:min-h-9 inline-flex items-center justify-center rounded-md border border-border bg-surface-sunken px-2.5 text-[13px] font-mono font-medium text-foreground hover:bg-surface-hover tabular-nums cursor-pointer"
                              >
                                {val === actualPaid ? 'Exact' : formatTaka(val)}
                              </button>
                            ))}
                        </div>
                        {cashTenderedNum > 0 && (
                          <div className="flex items-center justify-between pt-1.5 border-t border-border text-xs">
                            <span className="text-text-muted font-medium">
                              {cashTenderedNum >= actualPaid ? 'Change to return' : 'Short by'}
                            </span>
                            <span
                              className={`font-mono font-semibold tabular-nums ${
                                cashTenderedNum >= actualPaid
                                  ? 'text-[var(--success-text)]'
                                  : 'text-[var(--danger-text)]'
                              }`}
                            >
                              {cashTenderedNum >= actualPaid
                                ? formatTaka(cashChangeDue)
                                : formatTaka(roundCurrency(actualPaid - cashTenderedNum))}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    <div>
                      <Label htmlFor="collect-payment-note" className="sr-only">
                        Optional remarks or transaction reference
                      </Label>
                      <Input
                        id="collect-payment-note"
                        name="payment_note"
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder={
                          paymentMethod === 'mobile_banking'
                            ? 'bKash / Nagad TrxID or sender number'
                            : paymentMethod === 'bank'
                              ? 'Bank deposit slip or reference'
                              : 'Optional remarks'
                        }
                      />
                    </div>

                    {submitValidationError && (
                      <div
                        id="collect-submit-error"
                        role="alert"
                        className="rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2.5 text-xs font-medium text-[var(--danger-text)] flex items-start gap-2"
                      >
                        <WarningCircle className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{submitValidationError}</span>
                      </div>
                    )}

                    <Button
                      type="button"
                      size="lg"
                      className="w-full"
                      onClick={handleRequestConfirm}
                      disabled={submitting}
                      aria-describedby={submitValidationError ? 'collect-submit-error' : undefined}
                    >
                      {submitting ? (
                        <Loader2 size={18} strokeWidth={1.75} className="mr-2 animate-spin" />
                      ) : (
                        <CheckCircle2 size={18} strokeWidth={2} className="mr-2" />
                      )}
                      Collect {actualPaid > 0 ? formatTaka(actualPaid) : 'payment'} &amp; issue receipt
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
              Verify the student and payment totals before issuing the official receipt.
            </AlertDialogDescription>
          </AlertDialogHeader>

          {student && (
            <div className="rounded-lg bg-surface-sunken p-4 space-y-2.5 text-sm">
              <div className="flex justify-between items-start gap-4">
                <span className="text-text-muted shrink-0">Student</span>
                <span className="font-semibold text-foreground text-right min-w-0 break-words">
                  {student.name}
                </span>
              </div>
              <div className="flex justify-between items-start gap-4">
                <span className="text-text-muted shrink-0">Class / Roll</span>
                <span className="font-medium text-foreground text-right min-w-0 break-words">
                  {getJoinedName(student.classes) || 'N/A'}
                  {getJoinedName(student.sections) ? ` (${getJoinedName(student.sections)})` : ''} • Roll{' '}
                  {student.roll || student.student_id || 'N/A'}
                </span>
              </div>
              <div className="flex justify-between items-start gap-4">
                <span className="text-text-muted shrink-0">Items</span>
                <span className="font-medium text-foreground text-right min-w-0 break-words">
                  {billableLineItems.length} {billableLineItems.length === 1 ? 'item' : 'items'}
                  {hasMonthlyFeeSelected && activeMonths.length > 0
                    ? ` • ${selectedMonthNamesSummary}`
                    : ''}
                </span>
              </div>

              <div className="border-t border-border pt-2.5 space-y-1.5">
                <div className="flex justify-between items-baseline gap-4">
                  <span className="text-text-muted shrink-0">Fee Total</span>
                  <span className="font-mono font-medium text-foreground tabular-nums text-right shrink-0">
                    {formatTaka(totalDue)}
                  </span>
                </div>
                {arrearsToPayNum > 0 && (
                  <div className="flex justify-between items-baseline gap-4">
                    <span className="text-text-muted shrink-0">Arrears</span>
                    <span className="font-mono font-medium text-foreground tabular-nums text-right shrink-0">
                      {formatTaka(arrearsToPayNum)}
                    </span>
                  </div>
                )}
                {numDiscount > 0 && (
                  <div className="flex justify-between items-baseline gap-4">
                    <span className="text-text-muted shrink-0">Authorized Discount</span>
                    <span className="font-mono font-medium text-[var(--success-text)] tabular-nums text-right shrink-0">
                      -{formatTaka(numDiscount)}
                    </span>
                  </div>
                )}
                {numFine > 0 && (
                  <div className="flex justify-between items-baseline gap-4">
                    <span className="text-text-muted shrink-0">Late Fine</span>
                    <span className="font-mono font-medium text-foreground tabular-nums text-right shrink-0">
                      +{formatTaka(numFine)}
                    </span>
                  </div>
                )}
              </div>

              <div className="border-t border-border pt-2.5 space-y-1.5">
                <div className="flex justify-between items-baseline gap-4">
                  <span className="font-semibold text-foreground shrink-0">Net Payable</span>
                  <span className="font-mono font-semibold text-foreground tabular-nums text-right shrink-0">
                    {formatTaka(netPayable)}
                  </span>
                </div>
                <div className="flex justify-between items-baseline gap-4">
                  <span className="font-semibold text-foreground shrink-0">Amount Paid</span>
                  <span className="font-mono font-semibold text-[var(--success-text)] tabular-nums text-right shrink-0">
                    {formatTaka(actualPaid)}
                  </span>
                </div>
                {remainingDue > 0 && (
                  <div className="flex justify-between items-baseline gap-4">
                    <span className="text-text-muted shrink-0">Remaining Due</span>
                    <span className="font-mono font-semibold text-[var(--danger-text)] tabular-nums text-right shrink-0">
                      {formatTaka(remainingDue)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between items-baseline gap-4 pt-1">
                  <span className="text-text-muted shrink-0">Payment Method</span>
                  <span className="font-medium text-foreground text-right">
                    {PAYMENT_METHOD_LABELS[paymentMethod] || paymentMethod}
                  </span>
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
                'Confirm & Issue Receipt'
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ─── VOID PAYMENT DIALOG ─── */}
      <Credenza
        open={voidDialogOpen}
        onOpenChange={(open) => {
          setVoidDialogOpen(open);
          if (!open) setVoidReasonError(null);
        }}
      >
        <CredenzaContent className="sm:max-w-[440px] border-border">
          <CredenzaHeader>
            <CredenzaTitle className="flex items-center gap-2 text-destructive">
              <ShieldAlert size={20} /> Void tuition payment
            </CredenzaTitle>
            <CredenzaDescription className="text-xs text-muted-foreground mt-1">
              Voiding this payment will mark the receipt as void, adjust the student&apos;s dues, and
              reverse the associated income ledger entry.
            </CredenzaDescription>
          </CredenzaHeader>

          {paymentToVoid && (
            <div className="space-y-3 py-2 px-4 sm:px-0">
              <div className="p-3 bg-surface-sunken rounded-md text-xs space-y-1">
                <div className="flex justify-between items-baseline gap-4">
                  <span className="text-muted-foreground font-semibold shrink-0">Receipt:</span>
                  <span className="font-mono font-semibold text-foreground text-right">
                    {paymentToVoid.receipt_number}
                  </span>
                </div>
                <div className="flex justify-between items-baseline gap-4">
                  <span className="text-muted-foreground font-semibold shrink-0">Amount paid:</span>
                  <span className="font-mono font-semibold text-foreground text-right tabular-nums">
                    {formatTaka(paymentToVoid.amount_paid)}
                  </span>
                </div>
                <div className="flex justify-between items-baseline gap-4">
                  <span className="text-muted-foreground font-semibold shrink-0">Date:</span>
                  <span className="text-right">{formatDhakaDate(paymentToVoid.payment_date)}</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="void-payment-reason" className="font-semibold text-muted-foreground">
                  Reason for voiding *
                </Label>
                <Input
                  id="void-payment-reason"
                  name="void_reason"
                  value={voidReason}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setVoidReason(nextVal);
                    if (voidReasonError && nextVal.trim().length >= 3) {
                      setVoidReasonError(null);
                    }
                  }}
                  placeholder="Wrong student or amount entered"
                  aria-invalid={Boolean(voidReasonError)}
                  aria-describedby={
                    voidReasonError
                      ? 'void-payment-reason-error void-payment-reason-help'
                      : 'void-payment-reason-help'
                  }
                  className={`border font-medium ${
                    voidReasonError ? 'border-destructive focus-visible:ring-destructive/30' : 'border-input'
                  }`}
                />
                {voidReasonError && (
                  <p
                    id="void-payment-reason-error"
                    role="alert"
                    className="text-xs font-medium text-[var(--danger-text)]"
                  >
                    {voidReasonError}
                  </p>
                )}
                <p id="void-payment-reason-help" className="text-xs text-text-muted">
                  Enter at least 3 characters to explain why this receipt is being voided.
                </p>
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
              disabled={voiding}
              className="font-medium"
            >
              {voiding ? (
                <Loader2 size={16} className="mr-2 animate-spin" />
              ) : (
                <Ban size={16} className="mr-2" />
              )}
              Confirm void
            </Button>
          </CredenzaFooter>
        </CredenzaContent>
      </Credenza>
    </div>
  );
}
