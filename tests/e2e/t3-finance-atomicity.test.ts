import "./harness/bootstrap";
import assert from "node:assert/strict";
import { getHarnessState } from "./harness/bootstrap";
import {
  loadAppModule,
  makeNextRequest,
  resetHarness,
  setActiveActor,
  withEnv,
  withMockFetch,
  withMockNow,
} from "./harness/request";
import { maybeRunStandalone, registerE2ETest } from "./harness/runner";

const SUITE = "t3-finance-atomicity";

const ADMIN_ID = "11111111-1111-4111-8111-111111111101";
const ACCOUNTANT_ID = "11111111-1111-4111-8111-111111111102";
const TEACHER_ID = "11111111-1111-4111-8111-111111111103";

const CLASS_6_ID = "22222222-2222-4222-8222-222222222206";
const SEC_A_ID = "33333333-3333-4333-8333-333333333301";
const STU_1_ID = "44444444-4444-4444-8444-444444444401";
const TCH_1_ID = "55555555-5555-4555-8555-555555555501";
const STAFF_1_ID = "66666666-6666-4666-8666-666666666601";

const BKASH_ENV = {
  BKASH_APP_KEY: "test-bkash-app-key",
  BKASH_APP_SECRET: "test-bkash-secret",
  BKASH_USERNAME: "test-bkash-user",
  BKASH_PASSWORD: "test-bkash-pass",
  BKASH_BASE_URL: "https://bkash.sandbox.local/v1.2.0-beta",
};

function makeBkashMockFetch(opts: {
  orderId: string;
  amount: number;
  paymentId?: string;
  trxId?: string;
  refundTrxId?: string;
}): typeof globalThis.fetch {
  const paymentId = opts.paymentId ?? "BKASH-PAY-001";
  const trxId = opts.trxId ?? "TRX-999001";
  const refundTrxId = opts.refundTrxId ?? "REF-TRX-001";

  return async (input: string | URL | Request): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/token/grant")) {
      return new Response(JSON.stringify({ id_token: "bkash-token-123", expires_in: 3600 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.includes("/checkout/create")) {
      return new Response(
        JSON.stringify({
          paymentID: paymentId,
          bkashURL: `https://bkash.sandbox.local/pay/${paymentId}`,
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    if (url.includes("/payment/status")) {
      return new Response(
        JSON.stringify({
          transactionStatus: "Completed",
          trxID: trxId,
          merchantInvoiceNumber: opts.orderId,
          amount: opts.amount.toFixed(2),
          currency: "BDT",
          verificationTime: new Date().toISOString(),
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    if (url.includes("/payment/refund")) {
      return new Response(
        JSON.stringify({
          statusCode: "0000",
          refundTrxID: refundTrxId,
          amount: opts.amount.toFixed(2),
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    return new Response(JSON.stringify({ error: "Unhandled mock fetch URL" }), { status: 404 });
  };
}

async function seedFinanceWorld(year = 2026): Promise<void> {
  await resetHarness({
    tables: {
      school_info: [
        {
          id: "school-1",
          name: "Finance Model School",
          address: "Dhaka",
          phone: "01700000000",
          current_academic_year: String(year),
        },
      ],
      classes: [{ id: CLASS_6_ID, name: "Class 6", numeric_value: 6 }],
      sections: [{ id: SEC_A_ID, name: "A", class_id: CLASS_6_ID }],
      students: [
        {
          id: STU_1_ID,
          student_id: "STU-FIN-1",
          roll: "1",
          name: "Rahim Uddin",
          phone: "01711000001",
          class_id: CLASS_6_ID,
          section_id: SEC_A_ID,
          gender: "male",
        },
      ],
      fee_structure: [
        {
          id: "fs-tuition",
          class_name: "Class 6",
          fee_type: "tuition",
          amount: 2000,
          academic_year: String(year),
          is_active: true,
        },
      ],
      tuition_payments: [],
      income_entries: [],
      expense_entries: [],
      payment_orders: [],
      payment_refunds: [],
      payment_webhook_events: [],
      payment_idempotency_keys: [],
      finance_audit_logs: [],
      teachers: [
        { id: TCH_1_ID, name: "Teacher Karim", designation: "Lecturer", phone: "01755555555" },
      ],
      staff_salary_config: [
        {
          id: "ssc-t1",
          staff_id: TCH_1_ID,
          basic_salary: 20000,
          allowances: { house: 5000, medical: 1000 },
          deductions: { tax: 500 },
          is_active: true,
        },
      ],
      salary_payments: [],
      staffs: [
        { id: STAFF_1_ID, name: "Staff Salam", designation: "Office Assistant", phone: "01766666666" },
      ],
      staff_salary_configs: [
        {
          id: "ssc-s1",
          staff_id: STAFF_1_ID,
          basic_salary: 12000,
          allowances: { transport: 1500 },
          deductions: { pf: 500 },
          is_active: true,
        },
      ],
      staff_salary_payments: [],
      issued_certificates: [],
      attendance_records: [],
      exams: [],
      marks: [],
      results: [],
      grading_rules: [],
      class_routines: [],
      routine_settings: [],
      exam_schedules: [],
      notices: [],
      profiles: [
        { id: ADMIN_ID, role: "admin", full_name: "Admin" },
        { id: ACCOUNTANT_ID, role: "accountant", full_name: "Accountant" },
        { id: TEACHER_ID, role: "class_teacher", full_name: "Teacher" },
      ],
    },
  });
  setActiveActor({ id: ACCOUNTANT_ID, email: "acc@school.test" }, "accountant");
}

// T1-F4-01
registerE2ETest({
  id: "T1-F4-01",
  name: "POST /api/finance/tuition/collect collects monthly tuition & writes receipt, income, order, audit log",
  tier: 1,
  feature: "F4",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await seedFinanceWorld();
    const { POST } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/tuition/collect/route.ts"
    );

    const res = await POST(
      makeNextRequest("/api/finance/tuition/collect", {
        method: "POST",
        headers: { "Idempotency-Key": `idem-t1-${crypto.randomUUID()}` },
        body: {
          student_id: STU_1_ID,
          fee_details: [{ type: "tuition", amount: 2000, month: 1, year: 2026 }],
          year: 2026,
          amount_paid: 2000,
          payment_method: "cash",
        },
      })
    );
    assert.equal(res.status, 200);
    const json = (await res.json()) as { success: boolean; data: { receipt_number: string } };
    assert.equal(json.success, true);
    assert.ok(json.data.receipt_number.startsWith("RCP-2026-"));

    const st = getHarnessState();
    assert.equal(st.tables.tuition_payments.length, 1);
    assert.equal(st.tables.income_entries.length, 1);
    assert.equal(st.tables.payment_orders.length, 1);
    assert.equal(st.tables.finance_audit_logs.length, 1);
  },
});

// T1-F4-02
registerE2ETest({
  id: "T1-F4-02",
  name: "POST /api/finance/tuition/receipt returns formatted receipt and marks is_printed=true",
  tier: 1,
  feature: "F4",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await seedFinanceWorld();
    const { POST: collect } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/tuition/collect/route.ts"
    );
    const { POST: receipt } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/tuition/receipt/route.ts"
    );

    const cRes = await collect(
      makeNextRequest("/api/finance/tuition/collect", {
        method: "POST",
        body: {
          student_id: STU_1_ID,
          fee_details: [{ type: "tuition", amount: 2000, month: 1, year: 2026 }],
          year: 2026,
          amount_paid: 2000,
        },
      })
    );
    const cJson = (await cRes.json()) as { data: { id: string } };

    const rRes = await receipt(
      makeNextRequest("/api/finance/tuition/receipt", {
        method: "POST",
        body: { payment_id: cJson.data.id },
      })
    );
    assert.equal(rRes.status, 200);
    const rJson = (await rRes.json()) as { data: { amount_paid: number } };
    assert.equal(rJson.data.amount_paid, 2000);
    assert.equal(getHarnessState().tables.tuition_payments[0].is_printed, true);
  },
});

// T1-F4-03
registerE2ETest({
  id: "T1-F4-03",
  name: "POST /api/finance/tuition/void marks payment void and reverses income_entries & payment_orders",
  tier: 1,
  feature: "F4",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await seedFinanceWorld();
    const { POST: collect } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/tuition/collect/route.ts"
    );
    const { POST: voidPay } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/tuition/void/route.ts"
    );

    const cJson = (await (
      await collect(
        makeNextRequest("/api/finance/tuition/collect", {
          method: "POST",
          body: {
            student_id: STU_1_ID,
            fee_details: [{ type: "tuition", amount: 2000, month: 1, year: 2026 }],
            year: 2026,
            amount_paid: 2000,
          },
        })
      )
    ).json()) as { data: { id: string } };

    const vRes = await voidPay(
      makeNextRequest("/api/finance/tuition/void", {
        method: "POST",
        body: { payment_id: cJson.data.id, reason: "Duplicate entry" },
      })
    );
    assert.equal(vRes.status, 200);
    assert.equal(getHarnessState().tables.tuition_payments[0].status, "void");
    assert.equal(getHarnessState().tables.income_entries.length, 0);
    assert.equal(getHarnessState().tables.payment_orders[0].status, "REFUNDED");
  },
});

// T1-F4-04
registerE2ETest({
  id: "T1-F4-04",
  name: "POST /api/finance/salary/pay & staff-salary/pay compute net salary and insert expense entries",
  tier: 1,
  feature: "F4",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await seedFinanceWorld();
    const { POST: payTeacher } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/salary/pay/route.ts"
    );
    const { POST: payStaff } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/staff-salary/pay/route.ts"
    );

    const tRes = await payTeacher(
      makeNextRequest("/api/finance/salary/pay", {
        method: "POST",
        body: { staff_id: TCH_1_ID, month: 1, year: 2026 },
      })
    );
    assert.equal(tRes.status, 200);
    const tJson = (await tRes.json()) as { data: { slip_number: string; net_salary: number } };
    assert.ok(tJson.data.slip_number.startsWith("SAL-2026-"));
    // 20000 + 5000 + 1000 - 500 = 25500
    assert.equal(tJson.data.net_salary, 25500);

    const sRes = await payStaff(
      makeNextRequest("/api/finance/staff-salary/pay", {
        method: "POST",
        body: { staff_id: STAFF_1_ID, month: 1, year: 2026 },
      })
    );
    assert.equal(sRes.status, 200);
    const sJson = (await sRes.json()) as { data: { slip_number: string; net_salary: number } };
    assert.ok(sJson.data.slip_number.startsWith("STF-2026-"));
    // 12000 + 1500 - 500 = 13000
    assert.equal(sJson.data.net_salary, 13000);
    assert.equal(getHarnessState().tables.expense_entries.length, 2);
  },
});

// T1-F4-05
registerE2ETest({
  id: "T1-F4-05",
  name: "GET /api/finance/daily-closing & /report/monthly reconcile ledger totals and exclude voided payments",
  tier: 1,
  feature: "F4",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await seedFinanceWorld();
    const { POST: collect } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/tuition/collect/route.ts"
    );
    const { POST: voidPay } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/tuition/void/route.ts"
    );
    const { GET: dailyClosing } = await loadAppModule<{ GET: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/daily-closing/route.ts"
    );
    const { GET: monthlyReport } = await loadAppModule<{ GET: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/report/monthly/route.ts"
    );

    const fixedUtc = "2026-11-23T06:00:00.000Z"; // 12:00 BST Nov 23
    await withMockNow(fixedUtc, async () => {
      await collect(
        makeNextRequest("/api/finance/tuition/collect", {
          method: "POST",
          body: {
            student_id: STU_1_ID,
            fee_details: [{ type: "tuition", amount: 2000, month: 1, year: 2026 }],
            year: 2026,
            amount_paid: 2000,
          },
        })
      );
      const vJson = (await (
        await collect(
          makeNextRequest("/api/finance/tuition/collect", {
            method: "POST",
            body: {
              student_id: STU_1_ID,
              fee_details: [{ type: "tuition", amount: 2000, month: 2, year: 2026 }],
              year: 2026,
              amount_paid: 2000,
            },
          })
        )
      ).json()) as { data: { id: string } };
      await voidPay(
        makeNextRequest("/api/finance/tuition/void", {
          method: "POST",
          body: { payment_id: vJson.data.id, reason: "Entered twice" },
        })
      );

      const dcRes = await dailyClosing(
        makeNextRequest("/api/finance/daily-closing?date=2026-11-23")
      );
      assert.equal(dcRes.status, 200);
      const dcJson = (await dcRes.json()) as {
        data: { tuition_collected: number; net_cash_in_hand: number; tuition_count: number };
      };
      assert.equal(dcJson.data.tuition_collected, 2000);
      assert.equal(dcJson.data.tuition_count, 1);
      assert.equal(dcJson.data.net_cash_in_hand, 2000);

      const mrRes = await monthlyReport(
        makeNextRequest("/api/finance/report/monthly?month=1&year=2026")
      );
      assert.equal(mrRes.status, 200);
      const mrJson = (await mrRes.json()) as {
        data: { tuition_summary: { total_collected: number }; net_balance: number };
      };
      assert.equal(mrJson.data.tuition_summary.total_collected, 2000);
      assert.equal(mrJson.data.net_balance, 2000);
    });
  },
});

// T2-F4-01 (REMEDIATION M2)
registerE2ETest({
  id: "T2-F4-01",
  name: "Partial payment + balance collection: 1000 then 1000 succeeds (200), 3rd attempt blocked (409)",
  tier: 2,
  feature: "F4",
  suite: SUITE,
  kind: "remediation",
  milestone: "M2",
  async run() {
    await seedFinanceWorld();
    const { POST: collect } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/tuition/collect/route.ts"
    );

    const p1 = await collect(
      makeNextRequest("/api/finance/tuition/collect", {
        method: "POST",
        body: {
          student_id: STU_1_ID,
          fee_details: [{ type: "tuition", amount: 2000, month: 1, year: 2026 }],
          year: 2026,
          amount_paid: 1000,
        },
      })
    );
    assert.equal(p1.status, 200);

    const p2 = await collect(
      makeNextRequest("/api/finance/tuition/collect", {
        method: "POST",
        body: {
          student_id: STU_1_ID,
          fee_details: [{ type: "tuition", amount: 2000, month: 1, year: 2026 }],
          year: 2026,
          amount_paid: 1000,
        },
      })
    );
    assert.equal(p2.status, 200, "Remaining balance collection (1000 of 2000) must succeed, not 409");

    const p3 = await collect(
      makeNextRequest("/api/finance/tuition/collect", {
        method: "POST",
        body: {
          student_id: STU_1_ID,
          fee_details: [{ type: "tuition", amount: 2000, month: 1, year: 2026 }],
          year: 2026,
          amount_paid: 500,
        },
      })
    );
    assert.equal(p3.status, 409, "3rd collection after full 2000 settled must be blocked with 409");
  },
});

// T2-F4-02 (REMEDIATION M2)
registerE2ETest({
  id: "T2-F4-02",
  name: "Concurrent double-refund race condition blocked (at most 1 succeeds, cumulative refunds <= paid)",
  tier: 2,
  feature: "F4",
  suite: SUITE,
  kind: "remediation",
  milestone: "M2",
  async run() {
    await seedFinanceWorld();
    const { POST: collect } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/tuition/collect/route.ts"
    );
    const { POST: refund } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/payment/refund/route.ts"
    );

    const cJson = (await (
      await collect(
        makeNextRequest("/api/finance/tuition/collect", {
          method: "POST",
          body: {
            student_id: STU_1_ID,
            fee_details: [{ type: "tuition", amount: 2000, month: 1, year: 2026 }],
            year: 2026,
            amount_paid: 2000,
          },
        })
      )
    ).json()) as { data: { id: string } };

    const [r1, r2] = await Promise.all([
      refund(
        makeNextRequest("/api/finance/payment/refund", {
          method: "POST",
          body: { tuition_payment_id: cJson.data.id, amount: 2000, reason: "Concurrent refund A" },
        })
      ),
      refund(
        makeNextRequest("/api/finance/payment/refund", {
          method: "POST",
          body: { tuition_payment_id: cJson.data.id, amount: 2000, reason: "Concurrent refund B" },
        })
      ),
    ]);

    const okCount = [r1.status, r2.status].filter((s) => s === 200).length;
    const totalRefunded = getHarnessState().tables.payment_refunds.reduce(
      (sum, r) => sum + Number(r.amount || 0),
      0
    );
    assert.equal(okCount, 1, "At most ONE concurrent full refund must succeed");
    assert.ok(totalRefunded <= 2000, `Cumulative refunds (${totalRefunded}) exceeded paid (2000)`);
  },
});

// T2-F4-03 (REMEDIATION M2)
registerE2ETest({
  id: "T2-F4-03",
  name: "Partial refund reconciles due-calculator & dashboard-service (2000 paid - 500 refund = 1500 net, 500 due)",
  tier: 2,
  feature: "F4",
  suite: SUITE,
  kind: "remediation",
  milestone: "M2",
  async run() {
    await seedFinanceWorld();
    const { POST: collect } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/tuition/collect/route.ts"
    );
    const { POST: refund } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/payment/refund/route.ts"
    );
    const dueCalc = await loadAppModule<{
      calculateStudentOverdue: (params: Record<string, unknown>) => {
        amount_paid: number;
        outstanding: number;
      } | null;
    }>("src/lib/finance/due-calculator.ts");
    const { GET: getStats } = await loadAppModule<{ GET: (r: Request) => Promise<Response> }>(
      "src/app/api/dashboard/stats/route.ts"
    );

    const cJson = (await (
      await collect(
        makeNextRequest("/api/finance/tuition/collect", {
          method: "POST",
          body: {
            student_id: STU_1_ID,
            fee_details: [{ type: "tuition", amount: 2000, month: 1, year: 2026 }],
            year: 2026,
            amount_paid: 2000,
          },
        })
      )
    ).json()) as { data: { id: string } };

    const refRes = await refund(
      makeNextRequest("/api/finance/payment/refund", {
        method: "POST",
        body: { tuition_payment_id: cJson.data.id, amount: 500, reason: "Partial adjustment" },
      })
    );
    assert.equal(refRes.status, 200);

    const overdue = dueCalc.calculateStudentOverdue({
      student: { id: STU_1_ID, name: "Rahim Uddin", roll: "1" },
      className: "Class 6",
      month: 1,
      year: 2026,
      scheduledFee: 2000,
      payments: getHarnessState().tables.tuition_payments,
    });
    assert.ok(overdue, "Student must have 500 remaining due after 500 partial refund");
    assert.equal(overdue.amount_paid, 1500);
    assert.equal(overdue.outstanding, 500);

    setActiveActor({ id: ADMIN_ID, email: "admin@school.test" }, "admin");
    const statsJson = (await (
      await getStats(makeNextRequest("/api/dashboard/stats?range=30d"))
    ).json()) as { data: { finance: { totalCollection: number } } };
    assert.equal(
      statsJson.data.finance.totalCollection,
      1500,
      "Dashboard totalCollection must reflect 2000 - 500 refund = 1500"
    );
  },
});

// T2-F4-04 (REMEDIATION M2)
registerE2ETest({
  id: "T2-F4-04",
  name: "POST /api/finance/payment/create rejects unimplemented gateways (nagad/rocket) & already-settled items",
  tier: 2,
  feature: "F4",
  suite: SUITE,
  kind: "remediation",
  milestone: "M2",
  async run() {
    await seedFinanceWorld();
    const { POST: createOrder } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/payment/create/route.ts"
    );
    const { POST: collect } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/tuition/collect/route.ts"
    );

    const nagadRes = await createOrder(
      makeNextRequest("/api/finance/payment/create", {
        method: "POST",
        body: {
          student_id: STU_1_ID,
          fee_details: [{ type: "tuition", amount: 2000, month: 1, year: 2026 }],
          year: 2026,
          gateway: "nagad",
        },
      })
    );
    assert.equal(nagadRes.status, 400, "Unimplemented gateway nagad must be rejected with 400");

    // Settle Month 1 first, then try creating bkash order for Month 1
    await collect(
      makeNextRequest("/api/finance/tuition/collect", {
        method: "POST",
        body: {
          student_id: STU_1_ID,
          fee_details: [{ type: "tuition", amount: 2000, month: 1, year: 2026 }],
          year: 2026,
          amount_paid: 2000,
        },
      })
    );

    await withEnv(BKASH_ENV, async () => {
      await withMockFetch(
        makeBkashMockFetch({ orderId: "ORD-ANY", amount: 2000 }),
        async () => {
          const dupOrder = await createOrder(
            makeNextRequest("/api/finance/payment/create", {
              method: "POST",
              body: {
                student_id: STU_1_ID,
                fee_details: [{ type: "tuition", amount: 2000, month: 1, year: 2026 }],
                year: 2026,
                month: 1,
                gateway: "bkash",
              },
            })
          );
          assert.equal(
            dupOrder.status,
            409,
            "Creating online payment order for already-paid month must fail with 409"
          );
        }
      );
    });
  },
});

// T2-F4-05 (BASELINE)
registerE2ETest({
  id: "T2-F4-05",
  name: "POST /api/finance/payment/webhook rejects mock_sandbox (403), amount mismatch (409), order mismatch (401), replays (200)",
  tier: 2,
  feature: "F4",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await seedFinanceWorld();
    const { POST: webhook } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/payment/webhook/route.ts"
    );

    const mockRes = await webhook(
      makeNextRequest("/api/finance/payment/webhook?gateway=mock_sandbox", {
        method: "POST",
        body: { order_id: "ORD-1" },
      })
    );
    assert.equal(mockRes.status, 403);

    const orderId = "ORD-2026-WEBHOOK1";
    getHarnessState().tables.payment_orders.push({
      id: crypto.randomUUID(),
      order_id: orderId,
      student_id: STU_1_ID,
      class_name: "Class 6",
      section: "A",
      amount_due: 2000,
      amount_paid: 2000,
      discount: 0,
      fine: 0,
      currency: "BDT",
      fee_type: "tuition",
      fee_details: [{ type: "tuition", amount: 2000, month: 3, year: 2026 }],
      year: 2026,
      month: 3,
      status: "INITIATED",
      gateway: "bkash",
      payment_method: "mobile_banking",
      gateway_payment_id: "PAY-WH-1",
    });

    await withEnv(BKASH_ENV, async () => {
      // Mismatched inbound order reference -> 401
      await withMockFetch(
        makeBkashMockFetch({ orderId, amount: 2000, paymentId: "PAY-WH-1" }),
        async () => {
          const mismatchOrder = await webhook(
            makeNextRequest("/api/finance/payment/webhook?gateway=bkash", {
              method: "POST",
              body: { paymentID: "PAY-WH-1", merchantInvoiceNumber: "ORD-OTHER" },
            })
          );
          assert.equal(mismatchOrder.status, 401);
        }
      );

      // Gateway returns tampered amount 100 vs order 2000 -> 409 VERIFICATION_REQUIRED
      await withMockFetch(
        makeBkashMockFetch({ orderId, amount: 100, paymentId: "PAY-WH-1" }),
        async () => {
          const amtRes = await webhook(
            makeNextRequest("/api/finance/payment/webhook?gateway=bkash", {
              method: "POST",
              body: { paymentID: "PAY-WH-1", merchantInvoiceNumber: orderId },
            })
          );
          assert.equal(amtRes.status, 409);
          assert.equal(getHarnessState().tables.payment_orders[0].status, "VERIFICATION_REQUIRED");
        }
      );

      // Reset order to INITIATED & event table, then settle + replay idempotently
      getHarnessState().tables.payment_orders[0].status = "INITIATED";
      getHarnessState().tables.payment_webhook_events = [];

      await withMockFetch(
        makeBkashMockFetch({ orderId, amount: 2000, paymentId: "PAY-WH-1" }),
        async () => {
          const ok1 = await webhook(
            makeNextRequest("/api/finance/payment/webhook?gateway=bkash", {
              method: "POST",
              body: { paymentID: "PAY-WH-1", merchantInvoiceNumber: orderId },
            })
          );
          assert.equal(ok1.status, 200);
          assert.equal(getHarnessState().tables.tuition_payments.length, 1);

          const replay = await webhook(
            makeNextRequest("/api/finance/payment/webhook?gateway=bkash", {
              method: "POST",
              body: { paymentID: "PAY-WH-1", merchantInvoiceNumber: orderId },
            })
          );
          assert.equal(replay.status, 200);
          assert.equal(getHarnessState().tables.tuition_payments.length, 1);
        }
      );
    });
  },
});

// T2-F4-06 (REMEDIATION M2)
registerE2ETest({
  id: "T2-F4-06",
  name: "tuition/collect ignores forged client amount=1, rejects discount>gross, & void avoids ILIKE % collision",
  tier: 2,
  feature: "F4",
  suite: SUITE,
  kind: "remediation",
  milestone: "M2",
  async run() {
    await seedFinanceWorld();
    const { POST: collect } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/tuition/collect/route.ts"
    );
    const { POST: voidPay } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/tuition/void/route.ts"
    );

    // Forged amount=1 should still evaluate scheduledRate=2000
    const forgedRes = await collect(
      makeNextRequest("/api/finance/tuition/collect", {
        method: "POST",
        body: {
          student_id: STU_1_ID,
          fee_details: [{ type: "tuition", amount: 1, month: 1, year: 2026 }],
          year: 2026,
          amount_paid: 1,
        },
      })
    );
    assert.equal(forgedRes.status, 200);
    const forgedJson = (await forgedRes.json()) as { data: { id: string; amount_due: number } };
    assert.equal(forgedJson.data.amount_due, 2000);

    // Discount > gross rejected
    const badDisc = await collect(
      makeNextRequest("/api/finance/tuition/collect", {
        method: "POST",
        body: {
          student_id: STU_1_ID,
          fee_details: [{ type: "tuition", amount: 2000, month: 2, year: 2026 }],
          year: 2026,
          discount: 2500,
          amount_paid: 100,
        },
      })
    );
    assert.equal(badDisc.status, 400);

    // Seed an unrelated income entry whose description is a prefix match for RCP-2026-000001 -> e.g. RCP-2026-0000010
    const otherIncomeId = crypto.randomUUID();
    getHarnessState().tables.income_entries.push({
      id: otherIncomeId,
      category: "tuition",
      amount: 2000,
      description: "Fees collected (tuition) - Receipt: RCP-2026-0000010",
      reference_type: "tuition_payment",
      reference_id: crypto.randomUUID(),
    });

    await voidPay(
      makeNextRequest("/api/finance/tuition/void", {
        method: "POST",
        body: { payment_id: forgedJson.data.id, reason: "Cancel forged test" },
      })
    );

    assert.ok(
      getHarnessState().tables.income_entries.some((e) => e.id === otherIncomeId),
      "Voiding RCP-2026-000001 must NOT delete unrelated RCP-2026-0000010 via unescaped ILIKE"
    );
  },
});

// T3-01 (F1 x F4, BASELINE)
registerE2ETest({
  id: "T3-01",
  name: "F1 x F4: Tuition collect lowers /api/portal/data dues, tuition void restores dues immediately",
  tier: 3,
  feature: "F4",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await seedFinanceWorld();
    const { POST: collect } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/tuition/collect/route.ts"
    );
    const { POST: voidPay } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/tuition/void/route.ts"
    );
    const { createPortalSessionToken, PORTAL_SESSION_COOKIE } = await loadAppModule<{
      createPortalSessionToken: (id: string) => string;
      PORTAL_SESSION_COOKIE: string;
    }>("src/lib/portal-session.ts");
    const { GET: portalData } = await loadAppModule<{ GET: (r: Request) => Promise<Response> }>(
      "src/app/api/portal/data/route.ts"
    );

    const cookie = { [PORTAL_SESSION_COOKIE]: createPortalSessionToken(STU_1_ID) };
    const before = (await (
      await portalData(makeNextRequest("/api/portal/data", { cookies: cookie }))
    ).json()) as { finance: { dues: { totalOutstanding: number } } };

    const cJson = (await (
      await collect(
        makeNextRequest("/api/finance/tuition/collect", {
          method: "POST",
          body: {
            student_id: STU_1_ID,
            fee_details: [{ type: "tuition", amount: 2000, month: 1, year: 2026 }],
            year: 2026,
            amount_paid: 2000,
          },
        })
      )
    ).json()) as { data: { id: string } };

    const afterCollect = (await (
      await portalData(makeNextRequest("/api/portal/data", { cookies: cookie }))
    ).json()) as { finance: { dues: { totalOutstanding: number }; payments: unknown[] } };
    assert.equal(afterCollect.finance.dues.totalOutstanding, before.finance.dues.totalOutstanding - 2000);
    assert.equal(afterCollect.finance.payments.length, 1);

    await voidPay(
      makeNextRequest("/api/finance/tuition/void", {
        method: "POST",
        body: { payment_id: cJson.data.id, reason: "Void test" },
      })
    );

    const afterVoid = (await (
      await portalData(makeNextRequest("/api/portal/data", { cookies: cookie }))
    ).json()) as { finance: { dues: { totalOutstanding: number }; payments: unknown[] } };
    assert.equal(afterVoid.finance.dues.totalOutstanding, before.finance.dues.totalOutstanding);
    assert.equal(afterVoid.finance.payments.length, 0);
  },
});

// T3-05 (F4 x F6, BASELINE)
registerE2ETest({
  id: "T3-05",
  name: "F4 x F6: Collect with discount & fine -> tuition/receipt -> render standard/dual/pos HTML",
  tier: 3,
  feature: "F4",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await seedFinanceWorld();
    const { POST: collect } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/tuition/collect/route.ts"
    );
    const { POST: receipt } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/tuition/receipt/route.ts"
    );
    const financeDocs = await loadAppModule<{
      generateTuitionReceiptHtml: (
        data: Record<string, unknown>,
        opts?: { format?: "standard" | "dual" | "pos" }
      ) => string;
    }>("src/lib/print/templates/finance-docs.ts");

    const cJson = (await (
      await collect(
        makeNextRequest("/api/finance/tuition/collect", {
          method: "POST",
          body: {
            student_id: STU_1_ID,
            fee_details: [{ type: "tuition", amount: 2000, month: 1, year: 2026 }],
            year: 2026,
            discount: 200,
            fine: 100,
            amount_paid: 1900,
          },
        })
      )
    ).json()) as { data: { id: string } };

    const rJson = (await (
      await receipt(
        makeNextRequest("/api/finance/tuition/receipt", {
          method: "POST",
          body: { payment_id: cJson.data.id },
        })
      )
    ).json()) as { data: Record<string, unknown> };

    for (const format of ["standard", "dual", "pos"] as const) {
      const html = financeDocs.generateTuitionReceiptHtml(rJson.data, { format });
      assert.ok(html.includes("BDT"), `${format} receipt must include BDT`);
      assert.ok(!html.includes("৳"), `${format} receipt must not contain ৳`);
      assert.ok(html.includes("One Thousand Nine Hundred Taka Only"), `${format} must show amountInWords`);
      assert.ok(html.includes("RCP-2026-"), `${format} must include receipt serial`);
    }
  },
});

// T3-06 (F4 x F8, REMEDIATION M2)
registerE2ETest({
  id: "T3-06",
  name: "F4 x F8: Payment at 00:30 BST (18:30Z prev UTC day) appears in daily-closing & dashboard/stats for BD today",
  tier: 3,
  feature: "F4",
  suite: SUITE,
  kind: "remediation",
  milestone: "M3",
  async run() {
    await seedFinanceWorld();
    const { POST: collect } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/tuition/collect/route.ts"
    );
    const { GET: dailyClosing } = await loadAppModule<{ GET: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/daily-closing/route.ts"
    );
    const { GET: getStats } = await loadAppModule<{ GET: (r: Request) => Promise<Response> }>(
      "src/app/api/dashboard/stats/route.ts"
    );

    const bstMidnightPlus30 = "2026-11-22T18:30:00.000Z"; // 2026-11-23 00:30 BST
    await withMockNow(bstMidnightPlus30, async () => {
      const cRes = await collect(
        makeNextRequest("/api/finance/tuition/collect", {
          method: "POST",
          body: {
            student_id: STU_1_ID,
            fee_details: [{ type: "tuition", amount: 2000, month: 1, year: 2026 }],
            year: 2026,
            amount_paid: 2000,
          },
        })
      );
      assert.equal(cRes.status, 200);

      const dcJson = (await (
        await dailyClosing(makeNextRequest("/api/finance/daily-closing?date=2026-11-23"))
      ).json()) as { data: { tuition_collected: number } };
      assert.equal(dcJson.data.tuition_collected, 2000);

      setActiveActor({ id: ADMIN_ID, email: "admin@school.test" }, "admin");
      const statsJson = (await (
        await getStats(makeNextRequest("/api/dashboard/stats?range=today"))
      ).json()) as { data: { finance: { todayCollection: number; totalCollection: number } } };
      assert.equal(
        statsJson.data.finance.todayCollection,
        2000,
        "dashboard/stats todayCollection must use Dhaka UTC+6 bounds (18:30Z included in Nov 23)"
      );
    });
  },
});

// T3-07 (F4 x F2, BASELINE)
registerE2ETest({
  id: "T3-07",
  name: "F4 x F2: Online bkash payment -> forged webhook 409 -> authoritative reconcile (accountant 200, teacher 403)",
  tier: 3,
  feature: "F4",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await seedFinanceWorld();
    const { POST: createOrder } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/payment/create/route.ts"
    );
    const { POST: webhook } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/payment/webhook/route.ts"
    );
    const { POST: reconcile } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/payment/reconcile/route.ts"
    );

    await withEnv(BKASH_ENV, async () => {
      let orderId = "";
      await withMockFetch(
        makeBkashMockFetch({ orderId: "PENDING", amount: 2000, paymentId: "PAY-307" }),
        async () => {
          const res = await createOrder(
            makeNextRequest("/api/finance/payment/create", {
              method: "POST",
              body: {
                student_id: STU_1_ID,
                fee_details: [{ type: "tuition", amount: 2000, month: 4, year: 2026 }],
                year: 2026,
                month: 4,
                gateway: "bkash",
                payment_method: "mobile_banking",
              },
            })
          );
          assert.equal(res.status, 200);
          const json = (await res.json()) as { data: { order_id: string } };
          orderId = json.data.order_id;
        }
      );

      // Forged amount webhook sets VERIFICATION_REQUIRED
      await withMockFetch(
        makeBkashMockFetch({ orderId, amount: 10, paymentId: "PAY-307" }),
        async () => {
          const whRes = await webhook(
            makeNextRequest("/api/finance/payment/webhook?gateway=bkash", {
              method: "POST",
              body: { paymentID: "PAY-307", merchantInvoiceNumber: orderId },
            })
          );
          assert.equal(whRes.status, 409);
        }
      );

      // class_teacher blocked (403) from reconciling
      setActiveActor({ id: TEACHER_ID, email: "teacher@school.test" }, "class_teacher");
      const tchRes = await reconcile(
        makeNextRequest("/api/finance/payment/reconcile", {
          method: "POST",
          body: { order_id: orderId },
        })
      );
      assert.equal(tchRes.status, 403);

      // accountant reconciles once -> creates 1 tuition_payment & 1 income_entry
      setActiveActor({ id: ACCOUNTANT_ID, email: "acc@school.test" }, "accountant");
      await withMockFetch(
        makeBkashMockFetch({ orderId, amount: 2000, paymentId: "PAY-307" }),
        async () => {
          const recRes = await reconcile(
            makeNextRequest("/api/finance/payment/reconcile", {
              method: "POST",
              body: { order_id: orderId },
            })
          );
          assert.equal(recRes.status, 200);
          assert.equal(getHarnessState().tables.tuition_payments.length, 1);
          assert.equal(getHarnessState().tables.income_entries.length, 1);
        }
      );
    });
  },
});

// T4-J01 (Tier 4 Journey, REMEDIATION M2)
registerE2ETest({
  id: "T4-J01",
  name: "Journey: Fee structure -> partial collect (idempotent) -> balance collect -> partial refund -> reports & portal sync",
  tier: 4,
  feature: "F4",
  suite: SUITE,
  kind: "remediation",
  milestone: "M2",
  async run() {
    await seedFinanceWorld();
    const { POST: collect } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/tuition/collect/route.ts"
    );
    const { POST: refund } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/payment/refund/route.ts"
    );
    const { GET: dailyClosing } = await loadAppModule<{ GET: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/daily-closing/route.ts"
    );
    const { GET: yearlyReport } = await loadAppModule<{ GET: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/report/yearly/route.ts"
    );
    const { createPortalSessionToken, PORTAL_SESSION_COOKIE } = await loadAppModule<{
      createPortalSessionToken: (id: string) => string;
      PORTAL_SESSION_COOKIE: string;
    }>("src/lib/portal-session.ts");
    const { GET: portalData } = await loadAppModule<{ GET: (r: Request) => Promise<Response> }>(
      "src/app/api/portal/data/route.ts"
    );

    const k1 = `k1-${crypto.randomUUID()}`;
    const c1 = await collect(
      makeNextRequest("/api/finance/tuition/collect", {
        method: "POST",
        headers: { "Idempotency-Key": k1 },
        body: {
          student_id: STU_1_ID,
          fee_details: [{ type: "tuition", amount: 2000, month: 1, year: 2026 }],
          year: 2026,
          amount_paid: 1000,
        },
      })
    );
    assert.equal(c1.status, 200);
    // Idempotent replay of k1
    const c1Replay = await collect(
      makeNextRequest("/api/finance/tuition/collect", {
        method: "POST",
        headers: { "Idempotency-Key": k1 },
        body: {
          student_id: STU_1_ID,
          fee_details: [{ type: "tuition", amount: 2000, month: 1, year: 2026 }],
          year: 2026,
          amount_paid: 1000,
        },
      })
    );
    assert.equal(c1Replay.status, 200);
    assert.equal(getHarnessState().tables.tuition_payments.length, 1);

    // Balance collection of 1000
    const c2 = await collect(
      makeNextRequest("/api/finance/tuition/collect", {
        method: "POST",
        body: {
          student_id: STU_1_ID,
          fee_details: [{ type: "tuition", amount: 2000, month: 1, year: 2026 }],
          year: 2026,
          amount_paid: 1000,
        },
      })
    );
    assert.equal(c2.status, 200);
    const c2Json = (await c2.json()) as { data: { id: string } };

    // Partial refund 400 -> net 1600
    const rRes = await refund(
      makeNextRequest("/api/finance/payment/refund", {
        method: "POST",
        body: { tuition_payment_id: c2Json.data.id, amount: 400, reason: "Scholarship discount" },
      })
    );
    assert.equal(rRes.status, 200);

    const dcRes = await dailyClosing(
      makeNextRequest(
        `/api/finance/daily-closing?date=${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date())}`
      )
    );
    assert.equal(dcRes.status, 200);

    const yrJson = (await (
      await yearlyReport(makeNextRequest("/api/finance/report/yearly?year=2026"))
    ).json()) as { data: { total_income: number; total_expense: number; net_balance: number } };
    assert.equal(yrJson.data.net_balance, 1600);

    const pJson = (await (
      await portalData(
        makeNextRequest("/api/portal/data", {
          cookies: { [PORTAL_SESSION_COOKIE]: createPortalSessionToken(STU_1_ID) },
        })
      )
    ).json()) as { finance: { dues: { totalPaid: number } } };
    assert.equal(pJson.finance.dues.totalPaid, 1600);
  },
});

// T4-J02 (Tier 4 Journey, BASELINE)
registerE2ETest({
  id: "T4-J02",
  name: "Journey: Online payment order -> forged webhook defense -> bkash settlement -> idempotent replay -> refund & /verify revocation",
  tier: 4,
  feature: "F4",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await seedFinanceWorld();
    const { POST: createOrder } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/payment/create/route.ts"
    );
    const { POST: webhook } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/payment/webhook/route.ts"
    );
    const { POST: refund } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/payment/refund/route.ts"
    );

    await withEnv(BKASH_ENV, async () => {
      let orderId = "";
      await withMockFetch(
        makeBkashMockFetch({ orderId: "PENDING", amount: 2000, paymentId: "PAY-J02" }),
        async () => {
          const res = await createOrder(
            makeNextRequest("/api/finance/payment/create", {
              method: "POST",
              body: {
                student_id: STU_1_ID,
                fee_details: [{ type: "tuition", amount: 2000, month: 5, year: 2026 }],
                year: 2026,
                month: 5,
                gateway: "bkash",
                payment_method: "mobile_banking",
              },
            })
          );
          assert.equal(res.status, 200);
          const json = (await res.json()) as { data: { order_id: string } };
          orderId = json.data.order_id;
        }
      );

      // Blocked mock_sandbox
      const badGw = await webhook(
        makeNextRequest("/api/finance/payment/webhook?gateway=mock_sandbox", {
          method: "POST",
          body: { order_id: orderId },
        })
      );
      assert.equal(badGw.status, 403);

      // Legitimate webhook settlement + replay
      await withMockFetch(
        makeBkashMockFetch({ orderId, amount: 2000, paymentId: "PAY-J02" }),
        async () => {
          const ok = await webhook(
            makeNextRequest("/api/finance/payment/webhook?gateway=bkash", {
              method: "POST",
              body: { paymentID: "PAY-J02", merchantInvoiceNumber: orderId },
            })
          );
          assert.equal(ok.status, 200);
          const replay = await webhook(
            makeNextRequest("/api/finance/payment/webhook?gateway=bkash", {
              method: "POST",
              body: { paymentID: "PAY-J02", merchantInvoiceNumber: orderId },
            })
          );
          assert.equal(replay.status, 200);
          assert.equal(getHarnessState().tables.tuition_payments.length, 1);

          // Full refund
          const orderRow = getHarnessState().tables.payment_orders[0];
          const refRes = await refund(
            makeNextRequest("/api/finance/payment/refund", {
              method: "POST",
              body: {
                payment_order_id: orderRow.id,
                amount: 2000,
                reason: "Parent requested cancellation",
              },
            })
          );
          assert.equal(refRes.status, 200);
          assert.equal(getHarnessState().tables.payment_orders[0].status, "REFUNDED");
          assert.equal(getHarnessState().tables.tuition_payments[0].status, "refunded");

          // Verify serial now reports revoked
          const receiptNo = String(getHarnessState().tables.tuition_payments[0].receipt_number);
          const { createAdminClient } = await loadAppModule<{
            createAdminClient: () => {
              rpc: (
                fn: string,
                args: Record<string, unknown>
              ) => Promise<{ data: Record<string, unknown> }>;
            };
          }>("src/lib/supabase/admin.ts");
          const vRes = await createAdminClient().rpc("verify_document_by_serial", {
            p_serial: receiptNo,
          });
          assert.equal(vRes.data.valid, false);
          assert.equal(vRes.data.revoked, true);
        }
      );
    });
  },
});

// T4-J05 (Tier 4 Journey, REMEDIATION M2)
registerE2ETest({
  id: "T4-J05",
  name: "Journey: Payroll at 00:30 BST (18:30Z prev UTC day) records BD expense_date & appears in BD daily closing",
  tier: 4,
  feature: "F4",
  suite: SUITE,
  kind: "remediation",
  milestone: "M2",
  async run() {
    await seedFinanceWorld();
    const { POST: payTeacher } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/salary/pay/route.ts"
    );
    const { POST: payStaff } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/staff-salary/pay/route.ts"
    );
    const { POST: getSlip } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/salary/slip/route.ts"
    );
    const { GET: dailyClosing } = await loadAppModule<{ GET: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/daily-closing/route.ts"
    );

    const bst0030 = "2026-11-22T18:30:00.000Z"; // 2026-11-23 00:30 BST
    await withMockNow(bst0030, async () => {
      const tRes = await payTeacher(
        makeNextRequest("/api/finance/salary/pay", {
          method: "POST",
          body: { staff_id: TCH_1_ID, month: 11, year: 2026 },
        })
      );
      assert.equal(tRes.status, 200);
      const tJson = (await tRes.json()) as { data: { id: string; slip_number: string } };

      const dup = await payTeacher(
        makeNextRequest("/api/finance/salary/pay", {
          method: "POST",
          body: { staff_id: TCH_1_ID, month: 11, year: 2026 },
        })
      );
      assert.equal(dup.status, 409);

      const sRes = await payStaff(
        makeNextRequest("/api/finance/staff-salary/pay", {
          method: "POST",
          body: { staff_id: STAFF_1_ID, month: 11, year: 2026 },
        })
      );
      assert.equal(sRes.status, 200);

      const slipRes = await getSlip(
        makeNextRequest("/api/finance/salary/slip", {
          method: "POST",
          body: { salary_id: tJson.data.id },
        })
      );
      assert.equal(slipRes.status, 200);

      const expenses = getHarnessState().tables.expense_entries;
      assert.equal(expenses.length, 2);
      for (const exp of expenses) {
        assert.equal(
          exp.expense_date,
          "2026-11-23",
          "expense_date at 00:30 BST must be 2026-11-23 (Asia/Dhaka), not 2026-11-22 (UTC)"
        );
      }

      const dcJson = (await (
        await dailyClosing(makeNextRequest("/api/finance/daily-closing?date=2026-11-23"))
      ).json()) as { data: { salary_paid: number } };
      assert.equal(dcJson.data.salary_paid, 38500);
    });
  },
});

void maybeRunStandalone(import.meta.url);
