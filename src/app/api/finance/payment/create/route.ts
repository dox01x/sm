import { generateDocumentCode } from "@/lib/document-codes";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireRole, sanitizeApiError, type AuthContext } from "@/lib/api-auth";
import { createAdminClient, tryCreateAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  PORTAL_SESSION_COOKIE,
  clearPortalSessionCookie,
  isPortalSessionVersionValid,
  verifyPortalSessionPayload,
} from "@/lib/portal-session";
import type { Database } from "@/lib/database.types";
import { checkDistributedRateLimit, extractClientIp } from "@/lib/rate-limit";
import { PaymentGatewayManager } from "@/lib/payment/gateway-manager";
import { SSLCommerzGateway } from "@/lib/payment/gateways/sslcommerz";
import {
  acquireIdempotencyLock,
  completeIdempotencyLock,
  releaseIdempotencyLock,
} from "@/lib/payment/idempotency";
import { getMonthName, isPaymentVoid, roundCurrency } from "@/lib/finance-utils";
import { matchesClassName } from "@/lib/class-normalization";
import type { FeeItemDetail, PaymentInitiationResult, PaymentOrder } from "@/lib/payment/types";
import { formatZodError, paymentCreateSchema } from "@/lib/schemas/api";

interface ExistingTuitionRow {
  id: string;
  receipt_number: string;
  payment_date: string | null;
  fee_details: unknown;
  amount_paid?: number | string | null;
  discount?: number | string | null;
  fine?: number | string | null;
  status?: string | null;
  note?: string | null;
  void_reason?: string | null;
}

interface InitiationResponseData {
  success: boolean;
  order_id: string;
  status: string;
  gateway_payment_id?: string;
  redirect_url?: string;
  amount_paid?: number;
  error?: string;
}

const TRUSTED_PAYMENT_HOSTS: Record<string, readonly string[]> = {
  bkash: [
    "bka.sh",
    "bkash.com",
    "pay.bka.sh",
    "tokenized.pay.bka.sh",
    "tokenized.sandbox.bka.sh",
    "checkout.sandbox.bka.sh",
  ],
  sslcommerz: ["sslcommerz.com", "sandbox.sslcommerz.com", "securepay.sslcommerz.com"],
};

function sanitizePaymentRedirectUrl(
  rawUrl: string | undefined | null,
  gateway: string
): string | undefined {
  if (!rawUrl || typeof rawUrl !== "string") return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\u0000-\u001F\u007F]/.test(trimmed)) return undefined;

  // Allow relative same-origin paths for mock_sandbox (never protocol-relative //)
  if (trimmed.startsWith("/") && !trimmed.startsWith("//") && !trimmed.includes("\\")) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    const normalizedGateway = gateway.trim().toLowerCase();
    const isDevLocal =
      process.env.NODE_ENV !== "production" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");

    if (parsed.protocol !== "https:" && !(isDevLocal && parsed.protocol === "http:")) {
      return undefined;
    }

    const host = parsed.hostname.toLowerCase();
    const allowedSuffixes = TRUSTED_PAYMENT_HOSTS[normalizedGateway];
    if (allowedSuffixes) {
      const hostAllowed = allowedSuffixes.some(
        (suffix) => host === suffix || host.endsWith(`.${suffix}`)
      );
      if (hostAllowed) return parsed.toString();

      // Also allow the explicitly configured gateway base URL host (e.g. BKASH_BASE_URL)
      if (normalizedGateway === "bkash" && process.env.BKASH_BASE_URL) {
        try {
          if (host === new URL(process.env.BKASH_BASE_URL).hostname.toLowerCase()) {
            return parsed.toString();
          }
        } catch {
          // ignore malformed env URL
        }
      }

      // Allow local/test sandbox fixture hostnames only outside production
      if (
        process.env.NODE_ENV !== "production" &&
        (host === "localhost" ||
          host === "127.0.0.1" ||
          host.endsWith(".local") ||
          host.endsWith(".test"))
      ) {
        return parsed.toString();
      }
      return undefined;
    }

    const configuredAppUrl = (process.env.NEXT_PUBLIC_APP_URL || "").trim();
    if (configuredAppUrl) {
      try {
        if (parsed.origin === new URL(configuredAppUrl).origin) {
          return parsed.toString();
        }
      } catch {
        // ignore invalid configured URL
      }
    }
    return isDevLocal ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

export async function POST(request: Request) {
  let idempotencyKey: string | null = null;
  let idempLockToken: string | undefined;
  let idempLockAcquired = false;
  let authContext: (AuthContext & { role: string }) | null = null;
  let lockClient: SupabaseClient<Database> | null = null;

  try {
    const ip = extractClientIp(request.headers);
    const rateLimit = await checkDistributedRateLimit({
      key: `payment_create:ip:${ip}`,
      maxAttempts: 30,
      windowSeconds: 60,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: "Too many payment attempts. Please try again later." },
        { status: 429, headers: { "Retry-After": String(rateLimit.retryAfter || 60) } }
      );
    }

    // Support either Finance staff OR a verified Student/Guardian Portal session paying for their own account
    let user: { id: string; email?: string };
    let supabase: SupabaseClient<Database>;
    let isPortalSession = false;
    let portalStudentId: string | null = null;

    const cookieHeader = request.headers.get("cookie") || "";
    const portalCookieMatch = cookieHeader.match(new RegExp(`(?:^|;\\s*)${PORTAL_SESSION_COOKIE}=([^;]+)`));
    let portalToken: string | null = null;
    if (portalCookieMatch) {
      try {
        portalToken = decodeURIComponent(portalCookieMatch[1]);
      } catch {
        portalToken = null;
      }
    }
    const verifiedPortalSession = verifyPortalSessionPayload(portalToken);

    const staffAuth = await requireRole(["super_admin", "admin", "accountant"]);
    if (staffAuth instanceof NextResponse) {
      if (!verifiedPortalSession) {
        return staffAuth;
      }
      isPortalSession = true;
      portalStudentId = verifiedPortalSession.studentId;
      try {
        supabase = createAdminClient();
      } catch {
        supabase = await createServerSupabaseClient();
      }
      if (!(await isPortalSessionVersionValid(supabase, verifiedPortalSession))) {
        const revokedRes = NextResponse.json(
          { success: false, error: "Portal session revoked. Please sign in again." },
          { status: 401 }
        );
        clearPortalSessionCookie(revokedRes);
        return revokedRes;
      }
      user = { id: verifiedPortalSession.studentId };
      lockClient = supabase;
    } else {
      authContext = staffAuth;
      user = staffAuth.user;
      supabase = staffAuth.supabase;
      lockClient = supabase;
    }

    idempotencyKey = request.headers.get("Idempotency-Key")?.trim() || null;

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON request body" },
        { status: 400 }
      );
    }

    const parsed = paymentCreateSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const {
      student_id,
      fee_details,
      year,
      month,
      gateway,
      payment_method,
      discount,
      fine,
      note,
    } = parsed.data;

    // Portal payers can only initiate online gateway payments for their own authenticated student_id (no counter/discounts)
    if (isPortalSession) {
      if (student_id !== portalStudentId) {
        return NextResponse.json(
          { success: false, error: "Forbidden: cannot initiate payment for another student" },
          { status: 403 }
        );
      }
      if (gateway === "counter") {
        return NextResponse.json(
          { success: false, error: "Portal payments must use an online payment gateway" },
          { status: 400 }
        );
      }
    }

    const parsedYear = year ?? new Date().getFullYear();
    const parsedDiscount = isPortalSession ? 0 : roundCurrency(discount);
    const parsedFine = isPortalSession ? 0 : roundCurrency(fine);

    // Reject disallowed or unconfigured online gateways BEFORE locking/creating DB rows
    let resolvedOnlineGateway: ReturnType<typeof PaymentGatewayManager.resolveGateway> | null = null;
    if (gateway !== "counter") {
      if (
        (gateway === "mock" || gateway === "mock_sandbox") &&
        !PaymentGatewayManager.isMockAllowed()
      ) {
        return NextResponse.json(
          { success: false, error: "Mock payment gateway is disabled in production" },
          { status: 400 }
        );
      }
      try {
        resolvedOnlineGateway = PaymentGatewayManager.resolveGateway(gateway);
      } catch (gwErr) {
        return NextResponse.json(
          {
            success: false,
            error:
              gwErr instanceof Error && gwErr.message
                ? gwErr.message
                : "Selected payment gateway is unavailable",
          },
          { status: 400 }
        );
      }
      const configuredAppUrlPrecheck = process.env.NEXT_PUBLIC_APP_URL?.trim();
      const hasValidAppUrlPrecheck = Boolean(
        configuredAppUrlPrecheck && /^https?:\/\//i.test(configuredAppUrlPrecheck)
      );
      if (!hasValidAppUrlPrecheck && process.env.NODE_ENV === "production") {
        console.error("[PaymentCreate] NEXT_PUBLIC_APP_URL is missing or invalid in production.");
        return NextResponse.json(
          { success: false, error: "Online payment callback URL is not configured." },
          { status: 503 }
        );
      }
    }

    // 1. Check & Acquire Idempotency Lock (service_role client required under RLS lockdown)
    const idempDb = tryCreateAdminClient(supabase);
    lockClient = idempDb;
    if (idempotencyKey) {
      const lock = await acquireIdempotencyLock(
        idempDb,
        idempotencyKey,
        "payment_order_create",
        parsed.data,
        user.id
      );
      idempLockToken = lock.lockToken;

      if (lock.isDuplicate) {
        if (lock.inProgress) {
          return NextResponse.json(
            { success: false, error: lock.error || "Request already in progress" },
            { status: 409 }
          );
        }
        if (lock.cachedResponse) {
          return NextResponse.json(lock.cachedResponse.body, {
            status: lock.cachedResponse.status,
          });
        }
        return NextResponse.json(
          { success: false, error: lock.error || "Idempotency conflict" },
          { status: lock.error?.toLowerCase().includes("unable to verify") ? 503 : 409 }
        );
      }
      idempLockAcquired = true;
    }

    // 2. Fetch student details
    const { data: student, error: stdErr } = await supabase
      .from("students")
      .select("id, name, roll, class_id, classes(name), sections(name)")
      .eq("id", student_id)
      .maybeSingle();

    if (stdErr) {
      if (idempotencyKey) await releaseIdempotencyLock(idempDb, idempotencyKey, idempLockToken);
      return NextResponse.json(
        { success: false, error: sanitizeApiError(stdErr, "Failed to load student record") },
        { status: 500 }
      );
    }
    if (!student) {
      if (idempotencyKey) await releaseIdempotencyLock(idempDb, idempotencyKey, idempLockToken);
      return NextResponse.json({ success: false, error: "Student not found" }, { status: 404 });
    }

    const classRel = student.classes as { name?: string } | null;
    const sectionRel = student.sections as { name?: string } | null;
    const className = classRel?.name || "N/A";
    const sectionName = sectionRel?.name || "";

    // 3. Authoritative Server-Side Fee Lookup & Calculation
    const { data: allYearFees } = await supabase
      .from("fee_structure")
      .select("class_name, fee_type, amount")
      .eq("academic_year", parsedYear.toString())
      .eq("is_active", true);

    const exactFees = (allYearFees || []).filter(
      (f) => f.class_name.trim().toLowerCase() === className.trim().toLowerCase()
    );
    const feeStructure =
      exactFees.length > 0
        ? exactFees
        : (allYearFees || []).filter((f) => matchesClassName(f.class_name, className));

    const feeMap = new Map<string, number>();
    feeStructure.forEach((f) => {
      feeMap.set(f.fee_type.toLowerCase().trim(), Number(f.amount));
    });

    const canonicalFeeKey = (rawType: string): string => {
      const norm = rawType.toLowerCase().trim();
      if (norm === "tuition fee") return "tuition";
      if (norm === "boarding") return "hostel";
      return norm;
    };

    const resolveScheduledRate = (rawType: string): number | undefined => {
      const norm = rawType.toLowerCase().trim();
      const canonical = canonicalFeeKey(rawType);
      return feeMap.get(norm) ?? feeMap.get(canonical);
    };

    // Check existing active unexpired online payment orders to prevent concurrent double-settlement
    const activeOrderKeys = new Set<string>();
    const { data: activeOrders } = await supabase
      .from("payment_orders")
      .select("fee_details, status, expires_at")
      .eq("student_id", student_id)
      .eq("year", parsedYear)
      .in("status", ["CREATED", "INITIATED", "PENDING", "PROCESSING"]);

    const nowMs = Date.now();
    for (const ord of activeOrders || []) {
      const expiresAt = (ord as { expires_at?: string | null }).expires_at;
      if (expiresAt && new Date(expiresAt).getTime() <= nowMs) continue;
      const details = Array.isArray((ord as { fee_details?: unknown }).fee_details)
        ? ((ord as { fee_details: FeeItemDetail[] }).fee_details)
        : [];
      for (const fd of details) {
        if (!fd?.type || fd.type === "arrears") continue;
        const fKey = canonicalFeeKey(fd.type);
        if (fd.month) activeOrderKeys.add(`${fKey}__${fd.month}__${fd.year || parsedYear}`);
        else if (fd.exam_name) activeOrderKeys.add(`${fKey}__${fd.exam_name.toLowerCase().trim()}__${fd.year || parsedYear}`);
        else activeOrderKeys.add(`${fKey}__yearly__${fd.year || parsedYear}`);
      }
    }

    // Check existing settled tuition payments for this student & year
    const { data: rawExistingPayments } = await supabase
      .from("tuition_payments")
      .select("id, receipt_number, payment_date, fee_details, amount_paid, discount, fine, status, note, void_reason")
      .eq("student_id", student_id)
      .eq("year", parsedYear);

    const existingPayments = (
      (rawExistingPayments || []) as unknown as ExistingTuitionRow[]
    ).filter((p) => !isPaymentVoid(p));

    const cumulativePaidByKey = new Map<string, number>();
    const paidDetailsByKey = new Map<string, { receipt: string; date: string }>();

    for (const payment of existingPayments) {
      const details = Array.isArray(payment.fee_details)
        ? (payment.fee_details as FeeItemDetail[])
        : [];
      const detailsNominalTotal = details.reduce(
        (sum, d) => roundCurrency(sum + Number(d.amount || 0)),
        0
      );
      const hasAmountPaid =
        payment.amount_paid !== undefined && payment.amount_paid !== null;
      const effectiveSettledTotal = hasAmountPaid
        ? roundCurrency(
          Math.max(
            0,
            Number(payment.amount_paid || 0) +
            Number(payment.discount || 0) -
            Number(payment.fine || 0)
          )
        )
        : detailsNominalTotal;
      const allocationRatio =
        detailsNominalTotal > 0 && effectiveSettledTotal < detailsNominalTotal
          ? effectiveSettledTotal / detailsNominalTotal
          : 1;

      for (const fd of details) {
        if (fd.type === "arrears") continue;
        const fKey = canonicalFeeKey(fd.type);
        let key: string;
        if (fd.month) {
          key = `${fKey}__${fd.month}__${fd.year || parsedYear}`;
        } else if (fd.exam_name) {
          key = `${fKey}__${fd.exam_name.toLowerCase().trim()}__${fd.year || parsedYear}`;
        } else {
          key = `${fKey}__yearly__${fd.year || parsedYear}`;
        }

        const settledForItem = roundCurrency(Number(fd.amount || 0) * allocationRatio);
        const prev = cumulativePaidByKey.get(key) || 0;
        cumulativePaidByKey.set(key, roundCurrency(prev + settledForItem));
        paidDetailsByKey.set(key, {
          receipt: payment.receipt_number,
          date: payment.payment_date
            ? new Date(payment.payment_date).toLocaleDateString("en-GB", {
              timeZone: "Asia/Dhaka",
            })
            : "previous receipt",
        });
      }
    }

    let totalAmountDue = 0;
    const conflicts: string[] = [];
    const validatedFeeDetails: FeeItemDetail[] = [];

    for (const item of fee_details) {
      const fType = canonicalFeeKey(item.type);
      const scheduledRate = resolveScheduledRate(item.type);

      if (isPortalSession) {
        if (fType === "arrears" || scheduledRate === undefined || scheduledRate <= 0) {
          if (idempotencyKey) await releaseIdempotencyLock(idempDb, idempotencyKey, idempLockToken);
          return NextResponse.json(
            {
              success: false,
              error: `Fee type "${item.type}" is not configured for online portal payment`,
            },
            { status: 400 }
          );
        }
      }

      if (item.year !== undefined && item.year !== null && Number(item.year) !== parsedYear) {
        if (idempotencyKey) await releaseIdempotencyLock(idempDb, idempotencyKey, idempLockToken);
        return NextResponse.json(
          {
            success: false,
            error: `Fee item year (${item.year}) does not match payment year (${parsedYear}). Submit separate payments per academic year.`,
          },
          { status: 400 }
        );
      }

      let key = "";
      let alreadyPaid = 0;
      if (fType !== "arrears") {
        if (item.month) {
          key = `${fType}__${item.month}__${parsedYear}`;
        } else if (item.exam_name) {
          key = `${fType}__${item.exam_name.toLowerCase().trim()}__${parsedYear}`;
        } else {
          key = `${fType}__yearly__${parsedYear}`;
        }
        alreadyPaid = cumulativePaidByKey.get(key) || 0;

        if (gateway !== "counter" && activeOrderKeys.has(key)) {
          conflicts.push(`An online payment order is already in progress for ${item.type}`);
          continue;
        }
      }

      if (
        fType !== "arrears" &&
        scheduledRate !== undefined &&
        scheduledRate > 0 &&
        alreadyPaid >= scheduledRate
      ) {
        const detail = paidDetailsByKey.get(key);
        const label = item.month
          ? `${item.type} (${getMonthName(item.month)})`
          : item.exam_name
            ? `${item.type} (${item.exam_name})`
            : item.type;
        conflicts.push(
          `${label} has already been fully paid (BDT ${alreadyPaid}) on ${detail?.date || "previous receipt"} [Receipt: ${detail?.receipt || "N/A"}]`
        );
        continue;
      }

      // Enforce scheduled rate (capped to remaining balance) unless custom staff item / arrears
      const itemRate =
        scheduledRate !== undefined && scheduledRate > 0
          ? roundCurrency(Math.max(0, scheduledRate - alreadyPaid))
          : roundCurrency(item.amount);

      if (itemRate <= 0) {
        if (idempotencyKey) await releaseIdempotencyLock(idempDb, idempotencyKey, idempLockToken);
        return NextResponse.json(
          { success: false, error: `Invalid non-positive amount for fee "${item.type}"` },
          { status: 400 }
        );
      }

      totalAmountDue = roundCurrency(totalAmountDue + itemRate);
      validatedFeeDetails.push({
        type: fType === "tuition" ? "tuition" : item.type,
        amount: itemRate,
        month: item.month ?? undefined,
        year: item.year ?? parsedYear,
        exam_name: item.exam_name ?? undefined,
        description: item.description ?? undefined,
      });

      if (key) {
        cumulativePaidByKey.set(key, roundCurrency(alreadyPaid + itemRate));
      }
    }

    if (conflicts.length > 0) {
      if (idempotencyKey) await releaseIdempotencyLock(idempDb, idempotencyKey, idempLockToken);
      return NextResponse.json(
        {
          success: false,
          error: `Duplicate Payment conflict detected:\n${conflicts.join("\n")}`,
          conflicts,
        },
        { status: 409 }
      );
    }

    const grossPayable = roundCurrency(totalAmountDue + parsedFine);
    if (parsedDiscount > grossPayable) {
      if (idempotencyKey) await releaseIdempotencyLock(idempDb, idempotencyKey, idempLockToken);
      return NextResponse.json(
        { success: false, error: "Discount cannot exceed payable amount" },
        { status: 400 }
      );
    }

    const netPayable = roundCurrency(grossPayable - parsedDiscount);
    if (gateway !== "counter" && netPayable <= 0) {
      if (idempotencyKey) await releaseIdempotencyLock(idempDb, idempotencyKey, idempLockToken);
      return NextResponse.json(
        { success: false, error: "Online payment amount must be greater than zero" },
        { status: 400 }
      );
    }

    // 4. Generate Collision-Free Random Alphanumeric Order ID
    const orderId = generateDocumentCode("ORD", { year: parsedYear, length: 10 });

    const feeTypes = [...new Set(validatedFeeDetails.map((f) => f.type))];
    const fee_type = feeTypes.length > 1 ? "multiple" : feeTypes[0] || "tuition";

    // 5. Create Payment Order Record (via service_role client since payment_orders is SELECT-only under RLS)
    const { data: insertedRaw, error: insertErr } = await idempDb
      .from("payment_orders")
      .insert({
        order_id: orderId,
        student_id,
        class_name: className,
        section: sectionName,
        amount_due: totalAmountDue,
        amount_paid: netPayable,
        discount: parsedDiscount,
        fine: parsedFine,
        currency: "BDT",
        fee_type,
        fee_details: validatedFeeDetails as unknown as never,
        year: parsedYear,
        month: month ?? null,
        status: "CREATED",
        payment_method,
        gateway,
        idempotency_key: idempotencyKey,
        payer_id: isPortalSession ? null : user.id,
        collected_by: isPortalSession ? null : user.id,
        note: isPortalSession ? `[Portal] ${note || ""}`.trim() : (note || null),
        expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      })
      .select()
      .single();

    if (insertErr || !insertedRaw) {
      if (idempotencyKey) await releaseIdempotencyLock(idempDb, idempotencyKey, idempLockToken);
      return NextResponse.json(
        { success: false, error: sanitizeApiError(insertErr, "Failed to create payment order") },
        { status: 500 }
      );
    }

    const insertedOrder = insertedRaw as unknown as PaymentOrder;

    // 6. Handle Gateway Session Creation if Online
    let initiationResult: InitiationResponseData = {
      success: true,
      order_id: orderId,
      status: "CREATED",
      amount_paid: netPayable,
    };

    if (gateway !== "counter") {
      const gatewayInfo = resolvedOnlineGateway ?? PaymentGatewayManager.resolveGateway(gateway);
      const configuredAppUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
      const hasValidAppUrl = Boolean(configuredAppUrl && /^https?:\/\//i.test(configuredAppUrl));
      if (!hasValidAppUrl && process.env.NODE_ENV === "production") {
        if (idempotencyKey) await releaseIdempotencyLock(idempDb, idempotencyKey, idempLockToken);
        console.error("[PaymentCreate] NEXT_PUBLIC_APP_URL is missing or invalid in production.");
        return NextResponse.json(
          { success: false, error: "Online payment callback URL is not configured." },
          { status: 503 }
        );
      }
      const origin = hasValidAppUrl
        ? configuredAppUrl!.replace(/\/+$/, "")
        : new URL(request.url).origin;
      const callbackBase = `${origin}/api/finance/payment/callback`;
      const orderWithStudent: PaymentOrder = {
        ...insertedOrder,
        student_name: student.name,
      };

      let gResult: PaymentInitiationResult;
      try {
        if (gatewayInfo.adapter instanceof SSLCommerzGateway) {
          const successUrl = `${callbackBase}?orderID=${encodeURIComponent(orderId)}&status=success`;
          const failUrl = `${callbackBase}?orderID=${encodeURIComponent(orderId)}&status=failed`;
          const cancelUrl = `${callbackBase}?orderID=${encodeURIComponent(orderId)}&status=cancelled`;
          const ipnUrl = `${origin}/api/finance/payment/webhook?gateway=sslcommerz`;
          gResult = await gatewayInfo.adapter.createPayment(
            orderWithStudent,
            successUrl,
            failUrl,
            cancelUrl,
            ipnUrl
          );
        } else {
          gResult = await gatewayInfo.adapter.createPayment(orderWithStudent, callbackBase);
        }
      } catch (gwInitErr) {
        await idempDb
          .from("payment_orders")
          .update({
            status: "FAILED",
            idempotency_key: null,
            failure_reason: "Failed to initiate gateway payment",
          })
          .eq("id", insertedOrder.id);
        throw gwInitErr;
      }

      if (gResult.success) {
        const safeRedirectUrl = sanitizePaymentRedirectUrl(gResult.redirect_url, gateway);
        if (gResult.redirect_url && !safeRedirectUrl) {
          console.error("[PaymentCreate] Blocked untrusted gateway redirect_url for gateway:", gateway);
          await idempDb
            .from("payment_orders")
            .update({
              status: "FAILED",
              idempotency_key: null,
              failure_reason: "Untrusted gateway redirect URL rejected",
            })
            .eq("id", insertedOrder.id);
          if (idempotencyKey) {
            await releaseIdempotencyLock(idempDb, idempotencyKey, idempLockToken);
            idempLockAcquired = false;
          }

          return NextResponse.json(
            { success: false, error: "Payment gateway returned an invalid checkout URL." },
            { status: 502 }
          );
        }

        await idempDb
          .from("payment_orders")
          .update({
            status: "INITIATED",
            gateway_payment_id: gResult.gateway_payment_id || null,
            gateway_response: (gResult.raw_response ?? null) as never,
          })
          .eq("id", insertedOrder.id);

        initiationResult = {
          success: true,
          order_id: orderId,
          status: "INITIATED",
          gateway_payment_id: gResult.gateway_payment_id,
          redirect_url: safeRedirectUrl,
          amount_paid: netPayable,
        };
      } else {
        await idempDb
          .from("payment_orders")
          .update({
            status: "FAILED",
            idempotency_key: null,
            failure_reason: "Failed to initiate gateway payment",
          })
          .eq("id", insertedOrder.id);

        initiationResult = {
          success: false,
          order_id: orderId,
          status: "FAILED",
          error: "Failed to initiate gateway payment",
        };
      }
    }

    const responseStatus = initiationResult.success ? 200 : 502;
    const responsePayload = {
      success: initiationResult.success,
      data: {
        order: insertedOrder,
        ...initiationResult,
      },
    };

    if (idempotencyKey) {
      await completeIdempotencyLock(idempDb, idempotencyKey, responseStatus, responsePayload, idempLockToken);
    }

    return NextResponse.json(responsePayload, { status: responseStatus });
  } catch (error: unknown) {
    const releaseClient = lockClient ?? authContext?.supabase ?? null;
    if (idempLockAcquired && idempotencyKey && releaseClient) {
      await releaseIdempotencyLock(releaseClient, idempotencyKey, idempLockToken);
    }
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, "Internal server error") },
      { status: 500 }
    );
  }
}
