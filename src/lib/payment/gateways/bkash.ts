/**
 * Official bKash Tokenized Checkout (v1.2.0-beta) Gateway Adapter
 */

import { createHash, timingSafeEqual } from "crypto";
import {
  PaymentOrder,
  PaymentInitiationResult,
  PaymentExecutionResult,
  PaymentVerificationResult,
  PaymentRefundPayload,
  PaymentRefundResult,
  WebhookValidationResult,
} from "../types";

interface BkashGrantResponse {
  id_token?: string;
  expires_in?: number;
  statusMessage?: string;
}

interface BkashCreateResponse {
  paymentID?: string;
  bkashURL?: string;
  statusMessage?: string;
}

interface BkashExecuteResponse {
  statusCode?: string;
  trxID?: string;
  merchantInvoiceNumber?: string;
  amount?: string;
  currency?: string;
  paymentExecuteTime?: string;
  statusMessage?: string;
}

interface BkashQueryResponse {
  transactionStatus?: string;
  trxID?: string;
  merchantInvoiceNumber?: string;
  amount?: string;
  currency?: string;
  verificationTime?: string;
  paymentExecuteTime?: string;
  statusMessage?: string;
}

interface BkashRefundResponse {
  statusCode?: string;
  refundTrxID?: string;
  amount?: string;
  statusMessage?: string;
}

function safeGatewayError(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) {
    console.error("[bKash]", err.message);
  }
  return fallback;
}

const BKASH_TIMEOUT_MS = 15_000;

export class BkashGateway {
  private tokenCache: { token: string; expiresAt: number; appKey: string } | null = null;

  private get appKey(): string {
    return process.env.BKASH_APP_KEY || "";
  }

  private get appSecret(): string {
    return process.env.BKASH_APP_SECRET || "";
  }

  private get username(): string {
    return process.env.BKASH_USERNAME || "";
  }

  private get password(): string {
    return process.env.BKASH_PASSWORD || "";
  }

  private get baseUrl(): string {
    const configured = (process.env.BKASH_BASE_URL || "").trim();
    if (configured) return configured.replace(/\/+$/, "");
    if (process.env.NODE_ENV === "production") {
      return "";
    }
    return "https://tokenized.sandbox.bka.sh/v1.2.0-beta";
  }

  public isConfigured(): boolean {
    return Boolean(this.appKey && this.appSecret && this.username && this.password && this.baseUrl);
  }

  /**
   * Retrieves or refreshes the bKash Grant Token with in-memory caching.
   */
  private async getGrantToken(): Promise<string> {
    if (
      this.tokenCache &&
      this.tokenCache.appKey === this.appKey &&
      Date.now() < this.tokenCache.expiresAt
    ) {
      return this.tokenCache.token;
    }

    if (!this.isConfigured()) {
      throw new Error("bKash credentials not configured");
    }

    const res = await fetch(`${this.baseUrl}/tokenized/checkout/token/grant`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        username: this.username,
        password: this.password,
      },
      body: JSON.stringify({
        app_key: this.appKey,
        app_secret: this.appSecret,
      }),
      signal: AbortSignal.timeout(BKASH_TIMEOUT_MS),
    });

    const data = (await res.json()) as BkashGrantResponse;
    if (data && data.id_token) {
      // bKash tokens expire in 3600 seconds, refresh 5 minutes early
      this.tokenCache = {
        token: data.id_token,
        appKey: this.appKey,
        expiresAt: Date.now() + (data.expires_in ? (data.expires_in - 300) * 1000 : 3300 * 1000),
      };
      return data.id_token;
    }

    throw new Error(`bKash Token Grant failed: ${data?.statusMessage || "Unknown error"}`);
  }

  /**
   * Initiates payment creation on bKash.
   */
  async createPayment(
    order: PaymentOrder,
    callbackUrl: string
  ): Promise<PaymentInitiationResult> {
    try {
      const idToken = await this.getGrantToken();

      const payload = {
        mode: "0011",
        payerReference: order.student_id,
        callbackURL: callbackUrl,
        amount: order.amount_paid.toFixed(2),
        currency: order.currency || "BDT",
        intent: "sale",
        merchantInvoiceNumber: order.order_id,
      };

      const res = await fetch(`${this.baseUrl}/tokenized/checkout/create`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
          "X-APP-Key": this.appKey,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(BKASH_TIMEOUT_MS),
      });

      const data = (await res.json()) as BkashCreateResponse;

      if (data && data.paymentID && data.bkashURL) {
        return {
          success: true,
          order_id: order.order_id,
          gateway_payment_id: data.paymentID,
          redirect_url: data.bkashURL,
          status: "INITIATED",
          raw_response: data,
        };
      }

      return {
        success: false,
        order_id: order.order_id,
        status: "FAILED",
        message: data?.statusMessage || "bKash create payment failed",
        raw_response: data,
      };
    } catch (err: unknown) {
      return {
        success: false,
        order_id: order.order_id,
        status: "VERIFICATION_REQUIRED",
        message: safeGatewayError(err, "Failed to communicate with bKash API"),
      };
    }
  }

  /**
   * Executes payment on bKash after user PIN authorization.
   */
  async executePayment(paymentId: string): Promise<PaymentExecutionResult> {
    try {
      const idToken = await this.getGrantToken();

      const res = await fetch(`${this.baseUrl}/tokenized/checkout/execute`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
          "X-APP-Key": this.appKey,
        },
        body: JSON.stringify({ paymentID: paymentId }),
        signal: AbortSignal.timeout(BKASH_TIMEOUT_MS),
      });

      if (!res.ok) {
        return {
          success: false,
          order_id: "",
          status: res.status >= 500 ? "VERIFICATION_REQUIRED" : "FAILED",
          amount_paid: 0,
          currency: "",
          message: `bKash execute HTTP ${res.status}`,
        };
      }

      const data = (await res.json()) as BkashExecuteResponse;

      if (data && data.statusCode === "0000" && data.trxID) {
        const parsedAmount = Number(data.amount);
        const orderId = (data.merchantInvoiceNumber || "").trim();
        const currency = (data.currency || "").trim().toUpperCase();
        if (!orderId || !Number.isFinite(parsedAmount) || parsedAmount <= 0 || !currency) {
          return {
            success: false,
            order_id: orderId,
            gateway_transaction_id: data.trxID,
            status: "VERIFICATION_REQUIRED",
            amount_paid: 0,
            currency,
            message: "bKash execute response missing valid amount, currency, or invoice number",
            raw_response: data,
          };
        }
        return {
          success: true,
          order_id: orderId,
          gateway_transaction_id: data.trxID,
          status: "SUCCESS",
          amount_paid: parsedAmount,
          currency,
          paid_at: data.paymentExecuteTime || new Date().toISOString(),
          raw_response: data,
        };
      }

      if (data?.statusCode === "2062") {
        return {
          success: false,
          order_id: data?.merchantInvoiceNumber || "",
          status: "VERIFICATION_REQUIRED",
          amount_paid: 0,
          currency: "",
          message: data?.statusMessage || "bKash payment may already be completed; verify status",
          raw_response: data,
        };
      }

      return {
        success: false,
        order_id: data?.merchantInvoiceNumber || "",
        status: "FAILED",
        amount_paid: 0,
        currency: "",
        message: data?.statusMessage || "bKash payment execution failed",
        raw_response: data,
      };
    } catch (err: unknown) {
      return {
        success: false,
        order_id: "",
        status: "VERIFICATION_REQUIRED",
        amount_paid: 0,
        currency: "BDT",
        message: safeGatewayError(err, "bKash execution timeout or error"),
      };
    }
  }

  /**
   * Server-to-server query verification of payment status.
   */
  async queryPayment(paymentId: string): Promise<PaymentVerificationResult> {
    try {
      const idToken = await this.getGrantToken();

      const res = await fetch(`${this.baseUrl}/tokenized/checkout/payment/status`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
          "X-APP-Key": this.appKey,
        },
        body: JSON.stringify({ paymentID: paymentId }),
        signal: AbortSignal.timeout(BKASH_TIMEOUT_MS),
      });

      if (res.status === 401) {
        this.tokenCache = null;
      }
      if (!res.ok) {
        return {
          success: false,
          verified: false,
          order_id: "",
          status: "VERIFICATION_REQUIRED",
          message: `bKash status query returned HTTP ${res.status}`,
        };
      }

      const data = (await res.json()) as BkashQueryResponse;

      if (data && data.transactionStatus === "Completed" && data.trxID) {
        const parsedAmount = Number(data.amount);
        if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
          return {
            success: true,
            verified: false,
            order_id: data.merchantInvoiceNumber,
            status: "FAILED",
            message: "Invalid payment amount returned by bKash",
            raw_response: data,
          };
        }
        return {
          success: true,
          verified: true,
          status: "SUCCESS",
          order_id: data.merchantInvoiceNumber,
          gateway_transaction_id: data.trxID,
          amount_paid: parsedAmount,
          currency: (data.currency || "").trim().toUpperCase(),
          payment_time: data.verificationTime || data.paymentExecuteTime,
          raw_response: data,
        };
      }

      return {
        success: true,
        verified: false,
        order_id: data?.merchantInvoiceNumber,
        status: data?.transactionStatus === "Initiated" ? "PENDING" : "FAILED",
        message: data?.statusMessage || "Payment not settled",
        raw_response: data,
      };
    } catch (err: unknown) {
      return {
        success: false,
        verified: false,
        status: "VERIFICATION_REQUIRED",
        message: safeGatewayError(err, "bKash status query failed"),
      };
    }
  }

  /**
   * Issues refund via bKash.
   */
  async refundPayment(
    paymentId: string,
    trxId: string,
    payload: PaymentRefundPayload
  ): Promise<PaymentRefundResult> {
    try {
      const idToken = await this.getGrantToken();

      const res = await fetch(`${this.baseUrl}/tokenized/checkout/payment/refund`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
          "X-APP-Key": this.appKey,
        },
        body: JSON.stringify({
          paymentID: paymentId,
          amount: payload.amount.toFixed(2),
          trxID: trxId,
          sku: "Tuition_Refund",
          reason: payload.reason,
        }),
        signal: AbortSignal.timeout(BKASH_TIMEOUT_MS),
      });

      const data = (await res.json()) as BkashRefundResponse;

      if (data && data.statusCode === "0000" && data.refundTrxID) {
        return {
          success: true,
          refund_id: data.refundTrxID,
          gateway_refund_id: data.refundTrxID,
          amount: parseFloat(data.amount || String(payload.amount)),
          status: "COMPLETED",
          raw_response: data,
        };
      }

      return {
        success: false,
        refund_id: "",
        amount: payload.amount,
        status: "FAILED",
        message: data?.statusMessage || "bKash refund failed",
        raw_response: data,
      };
    } catch (err: unknown) {
      return {
        success: false,
        refund_id: "",
        amount: payload.amount,
        status: "FAILED",
        message: safeGatewayError(err, "Failed to process bKash refund"),
      };
    }
  }

  /**
   * Validates webhook payload via server-to-server status query.
   * Binds `order_id` exclusively from the authoritative bKash response (`merchantInvoiceNumber`).
   */
  async verifyWebhook(
    payload: Record<string, unknown>,
    signatureHeader?: string | null
  ): Promise<WebhookValidationResult> {
    const webhookSecret = (process.env.BKASH_WEBHOOK_SECRET || "").trim();
    if (!webhookSecret && process.env.NODE_ENV === "production") {
      return { is_valid: false, error: "bKash webhook secret is not configured" };
    }
    if (webhookSecret) {
      const provided = (signatureHeader || "").trim();
      if (!provided) {
        return { is_valid: false, error: "Missing bKash webhook signature" };
      }
      const expectedBuf = createHash("sha256").update(webhookSecret, "utf8").digest();
      const providedBuf = createHash("sha256").update(provided, "utf8").digest();
      if (!timingSafeEqual(expectedBuf, providedBuf)) {
        return { is_valid: false, error: "Invalid bKash webhook signature" };
      }
    }

    const paymentId = typeof payload.paymentID === "string" ? payload.paymentID.trim() : "";
    const status = typeof payload.status === "string" ? payload.status : undefined;
    const inboundInvoice =
      typeof payload.merchantInvoiceNumber === "string"
        ? payload.merchantInvoiceNumber.trim()
        : undefined;

    if (!paymentId) {
      return { is_valid: false, error: "Missing paymentID in webhook payload" };
    }

    // Always query authoritative status from bKash server
    const queryResult = await this.queryPayment(paymentId);

    if (!queryResult.verified) {
      return {
        is_valid: false,
        error: queryResult.message || "bKash server-to-server verification failed",
        raw_payload: payload,
      };
    }

    const authoritativeOrderId = queryResult.order_id?.trim();
    if (!authoritativeOrderId) {
      return {
        is_valid: false,
        error: "bKash verification response did not include an authoritative merchantInvoiceNumber",
        raw_payload: payload,
      };
    }

    if (inboundInvoice && inboundInvoice !== authoritativeOrderId) {
      return {
        is_valid: false,
        error: "Order ID mismatch between inbound webhook payload and authoritative bKash response",
        raw_payload: payload,
      };
    }

    const baseEventId = paymentId || queryResult.gateway_transaction_id || authoritativeOrderId;
    return {
      is_valid: true,
      event_id: `${baseEventId}_${queryResult.status}`,
      event_type: status || "PAYMENT_STATUS",
      order_id: authoritativeOrderId,
      gateway_transaction_id: queryResult.gateway_transaction_id,
      status: queryResult.status,
      amount: queryResult.amount_paid,
      currency: queryResult.currency,
      raw_payload: payload,
    };
  }
}
