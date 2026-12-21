/**
 * Official SSLCOMMERZ Hosted Checkout (v4) Gateway Adapter
 */

import { createHash, randomUUID, timingSafeEqual } from "crypto";
import {
  PaymentOrder,
  PaymentInitiationResult,
  PaymentVerificationResult,
  PaymentRefundPayload,
  PaymentRefundResult,
  WebhookValidationResult,
} from "../types";

interface SslCommerzCreateResponse {
  status?: string;
  sessionkey?: string;
  GatewayPageURL?: string;
  failedreason?: string;
}

interface SslCommerzValidationResponse {
  status?: string;
  tran_id?: string;
  bank_tran_id?: string;
  amount?: string;
  currency?: string;
  tran_date?: string;
  error?: string;
}

interface SslCommerzRefundResponse {
  status?: string;
  refund_ref_id?: string;
  errorReason?: string;
}

function safeGatewayError(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) {
    console.error("[SSLCommerz]", err.message);
  }
  return fallback;
}

const SSLCOMMERZ_TIMEOUT_MS = 15_000;

export class SSLCommerzGateway {
  private get storeId(): string {
    return process.env.SSLCOMMERZ_STORE_ID || "";
  }

  private get storePass(): string {
    return process.env.SSLCOMMERZ_STORE_PASSWORD || "";
  }

  private get isSandbox(): boolean {
    if (process.env.NODE_ENV === "production") {
      return process.env.SSLCOMMERZ_IS_SANDBOX === "true";
    }
    return process.env.SSLCOMMERZ_IS_SANDBOX !== "false";
  }

  private get baseUrl(): string {
    return this.isSandbox
      ? "https://sandbox.sslcommerz.com"
      : "https://securepay.sslcommerz.com";
  }

  public isConfigured(): boolean {
    return Boolean(this.storeId && this.storePass);
  }

  /**
   * Initializes hosted session with SSLCOMMERZ.
   */
  async createPayment(
    order: PaymentOrder,
    successUrl: string,
    failUrl: string,
    cancelUrl: string,
    ipnUrl: string
  ): Promise<PaymentInitiationResult> {
    try {
      if (!this.isConfigured()) {
        throw new Error("SSLCOMMERZ store credentials not configured");
      }

      const params = new URLSearchParams({
        store_id: this.storeId,
        store_passwd: this.storePass,
        total_amount: order.amount_paid.toFixed(2),
        currency: order.currency || "BDT",
        tran_id: order.order_id,
        success_url: successUrl,
        fail_url: failUrl,
        cancel_url: cancelUrl,
        ipn_url: ipnUrl,
        cus_name: order.student_name || "Student",
        cus_email: process.env.SSLCOMMERZ_FALLBACK_EMAIL || "accounts@basurhatmadrasah.edu.bd",
        cus_add1: "Happy Cottage, KG Residential Area, Basurhat, Companiganj, Noakhali",
        cus_city: "Noakhali",
        cus_country: "Bangladesh",
        cus_phone: process.env.SSLCOMMERZ_FALLBACK_PHONE || "N/A",
        shipping_method: "NO",
        product_name: `Tuition Fees (${order.fee_type})`,
        product_category: "Education",
        product_profile: "non-physical-goods",
      });

      const res = await fetch(`${this.baseUrl}/gwprocess/v4/api.php`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: params.toString(),
        signal: AbortSignal.timeout(SSLCOMMERZ_TIMEOUT_MS),
      });

      const data = (await res.json()) as SslCommerzCreateResponse;

      if (data && data.status === "SUCCESS" && data.GatewayPageURL) {
        return {
          success: true,
          order_id: order.order_id,
          gateway_payment_id: data.sessionkey,
          redirect_url: data.GatewayPageURL,
          status: "INITIATED",
          raw_response: data,
        };
      }

      return {
        success: false,
        order_id: order.order_id,
        status: "FAILED",
        message: data?.failedreason || "Failed to initialize SSLCOMMERZ session",
        raw_response: data,
      };
    } catch (err: unknown) {
      return {
        success: false,
        order_id: order.order_id,
        status: "VERIFICATION_REQUIRED",
        message: safeGatewayError(err, "Failed to connect to SSLCOMMERZ gateway"),
      };
    }
  }

  /**
   * Server-to-server Order Validation API.
   * Mandated by SSLCOMMERZ documentation to prevent forged IPN/callbacks.
   */
  async validateOrder(valId: string): Promise<PaymentVerificationResult> {
    try {
      if (!this.isConfigured()) {
        throw new Error("SSLCOMMERZ store credentials not configured");
      }

      const url = `${this.baseUrl}/validator/api/validationserverAPI.php?val_id=${encodeURIComponent(
        valId
      )}&store_id=${encodeURIComponent(this.storeId)}&store_passwd=${encodeURIComponent(
        this.storePass
      )}&format=json`;

      const res = await fetch(url, {
        signal: AbortSignal.timeout(SSLCOMMERZ_TIMEOUT_MS),
      });
      const data = (await res.json()) as SslCommerzValidationResponse;

      if (data && (data.status === "VALID" || data.status === "VALIDATED")) {
        const parsedAmount = Number(data.amount);
        if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
          return {
            success: true,
            verified: false,
            order_id: data.tran_id,
            status: "FAILED",
            message: "Invalid payment amount returned by SSLCOMMERZ",
            raw_response: data,
          };
        }
        return {
          success: true,
          verified: true,
          status: "SUCCESS",
          order_id: data.tran_id,
          gateway_transaction_id: data.bank_tran_id || data.tran_id,
          amount_paid: parsedAmount,
          currency: (data.currency || "").trim().toUpperCase(),
          payment_time: data.tran_date,
          raw_response: data,
        };
      }

      return {
        success: true,
        verified: false,
        order_id: data?.tran_id,
        status: "FAILED",
        message: data?.error || `Order validation returned status: ${data?.status || "UNKNOWN"}`,
        raw_response: data,
      };
    } catch (err: unknown) {
      return {
        success: false,
        verified: false,
        status: "VERIFICATION_REQUIRED",
        message: safeGatewayError(err, "SSLCOMMERZ validation API failed"),
      };
    }
  }

  /**
   * Unified gateway adapter method wrapping `validateOrder()` for reconciliation.
   */
  async queryPayment(valId: string): Promise<PaymentVerificationResult> {
    return this.validateOrder(valId);
  }

  /**
   * Initiates refund via SSLCOMMERZ merchantTransID validation/refund API.
   */
  async refundPayment(
    bankTranId: string,
    payload: PaymentRefundPayload
  ): Promise<PaymentRefundResult> {
    try {
      if (!this.isConfigured()) {
        throw new Error("SSLCOMMERZ store credentials not configured");
      }

      const url = `${this.baseUrl}/validator/api/merchantTransIDvalidationAPI.php?bank_tran_id=${encodeURIComponent(
        bankTranId
      )}&refund_amount=${payload.amount.toFixed(2)}&refund_remarks=${encodeURIComponent(
        payload.reason
      )}&store_id=${encodeURIComponent(this.storeId)}&store_passwd=${encodeURIComponent(
        this.storePass
      )}&format=json`;

      const res = await fetch(url, {
        signal: AbortSignal.timeout(SSLCOMMERZ_TIMEOUT_MS),
      });
      const data = (await res.json()) as SslCommerzRefundResponse;

      if (data && data.status === "success") {
        const fallbackRefId = `ref_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
        return {
          success: true,
          refund_id: data.refund_ref_id || fallbackRefId,
          gateway_refund_id: data.refund_ref_id,
          amount: payload.amount,
          status: "COMPLETED",
          raw_response: data,
        };
      }

      return {
        success: false,
        refund_id: "",
        amount: payload.amount,
        status: "FAILED",
        message: data?.errorReason || "SSLCOMMERZ refund failed",
        raw_response: data,
      };
    } catch (err: unknown) {
      return {
        success: false,
        refund_id: "",
        amount: payload.amount,
        status: "FAILED",
        message: safeGatewayError(err, "Error processing SSLCOMMERZ refund"),
      };
    }
  }

  private verifyIpnSignature(payload: Record<string, unknown>): boolean {
    const verifySign = typeof payload.verify_sign === "string" ? payload.verify_sign.trim() : "";
    const verifyKey = typeof payload.verify_key === "string" ? payload.verify_key.trim() : "";
    if (!verifySign && !verifyKey) {
      return process.env.NODE_ENV !== "production";
    }
    if (!verifySign || !verifyKey || !this.storePass) {
      return false;
    }

    const keys = verifyKey
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean);
    if (keys.length === 0) return false;

    const passHash = createHash("md5").update(this.storePass, "utf8").digest("hex");
    const entries: Array<[string, string]> = keys.map((k) => [
      k,
      typeof payload[k] === "string" || typeof payload[k] === "number" ? String(payload[k]) : "",
    ]);
    entries.push(["store_passwd", passHash]);
    entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

    const preHashString = entries.map(([k, v]) => `${k}=${v}`).join("&");
    const computed = createHash("md5").update(preHashString, "utf8").digest("hex");

    const actualBuf = Buffer.from(computed.toLowerCase(), "utf8");
    const expectedBuf = Buffer.from(verifySign.toLowerCase(), "utf8");
    return actualBuf.length === expectedBuf.length && timingSafeEqual(actualBuf, expectedBuf);
  }

  /**
   * Validates IPN webhook by verifying optional MD5 signature and executing Order Validation API with received `val_id`.
   * Binds `order_id` exclusively from the authoritative SSLCOMMERZ validation response (`tran_id`).
   */
  async verifyWebhook(payload: Record<string, unknown>): Promise<WebhookValidationResult> {
    const valId = typeof payload.val_id === "string" ? payload.val_id.trim() : "";
    const inboundTranId = typeof payload.tran_id === "string" ? payload.tran_id.trim() : undefined;

    if (!valId) {
      return { is_valid: false, error: "Missing val_id in SSLCOMMERZ IPN payload" };
    }

    if (!this.verifyIpnSignature(payload)) {
      return { is_valid: false, error: "Invalid SSLCOMMERZ IPN verify_sign signature" };
    }

    // Server-to-server Order Validation (authoritative source of truth)
    const valResult = await this.validateOrder(valId);

    if (!valResult.verified) {
      return {
        is_valid: false,
        error: valResult.message || "SSLCOMMERZ server-to-server validation failed",
        raw_payload: payload,
      };
    }

    const authoritativeOrderId = valResult.order_id?.trim();
    if (!authoritativeOrderId) {
      return {
        is_valid: false,
        error: "SSLCOMMERZ validation response did not include an authoritative tran_id",
        raw_payload: payload,
      };
    }

    if (inboundTranId && inboundTranId !== authoritativeOrderId) {
      return {
        is_valid: false,
        error: "Order ID mismatch between inbound IPN payload and authoritative SSLCOMMERZ response",
        raw_payload: payload,
      };
    }

    return {
      is_valid: true,
      event_id: valId,
      event_type: "IPN_PAYMENT_VALIDATION",
      order_id: authoritativeOrderId,
      gateway_transaction_id: valResult.gateway_transaction_id,
      status: valResult.status,
      amount: valResult.amount_paid,
      currency: valResult.currency,
      raw_payload: payload,
    };
  }
}
