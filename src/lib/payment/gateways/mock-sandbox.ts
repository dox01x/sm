/**
 * Mock / Sandbox Gateway for Local Development, Automated Tests & Demos
 */

import {
  PaymentOrder,
  PaymentInitiationResult,
  PaymentExecutionResult,
  PaymentVerificationResult,
  PaymentRefundPayload,
  PaymentRefundResult,
  WebhookValidationResult,
} from "../types";

export class MockSandboxGateway {
  public shouldSimulateTimeout: boolean = false;
  public shouldSimulateDecline: boolean = false;

  async createPayment(
    order: PaymentOrder,
    callbackUrl: string
  ): Promise<PaymentInitiationResult> {
    if (this.shouldSimulateTimeout) {
      return {
        success: false,
        order_id: order.order_id,
        status: "VERIFICATION_REQUIRED",
        message: "Simulated gateway connection timeout",
      };
    }

    const mockPaymentId = `mock_pay_${Date.now()}`;
    const redirectUrl = `${callbackUrl}?paymentID=${mockPaymentId}&orderID=${order.order_id}&status=success`;

    return {
      success: true,
      order_id: order.order_id,
      gateway_payment_id: mockPaymentId,
      redirect_url: redirectUrl,
      status: "INITIATED",
      raw_response: { mock: true, paymentID: mockPaymentId },
    };
  }

  async executePayment(paymentId: string): Promise<PaymentExecutionResult> {
    if (this.shouldSimulateDecline) {
      return {
        success: false,
        order_id: "",
        status: "FAILED",
        amount_paid: 0,
        currency: "BDT",
        message: "Simulated payment decline by bank/wallet",
      };
    }

    const mockTrxId = `TRX_${Date.now().toString().slice(-8)}`;

    return {
      success: true,
      order_id: `ORD_${paymentId}`,
      gateway_transaction_id: mockTrxId,
      status: "SUCCESS",
      amount_paid: 500,
      currency: "BDT",
      paid_at: new Date().toISOString(),
      raw_response: { mock: true, trxID: mockTrxId },
    };
  }

  async queryPayment(_paymentId: string): Promise<PaymentVerificationResult> {
    if (this.shouldSimulateTimeout) {
      return {
        success: false,
        verified: false,
        status: "VERIFICATION_REQUIRED",
        message: "Gateway query timeout",
      };
    }

    const mockTrxId = `TRX_${Date.now().toString().slice(-8)}`;

    return {
      success: true,
      verified: true,
      status: "SUCCESS",
      gateway_transaction_id: mockTrxId,
      amount_paid: 500,
      currency: "BDT",
      payment_time: new Date().toISOString(),
      raw_response: { mock: true, verified: true },
    };
  }

  async refundPayment(
    paymentId: string,
    trxId: string,
    payload: PaymentRefundPayload
  ): Promise<PaymentRefundResult> {
    const refundId = `MOCK_REF_${Date.now().toString().slice(-6)}`;

    return {
      success: true,
      refund_id: refundId,
      gateway_refund_id: refundId,
      amount: payload.amount,
      status: "COMPLETED",
      raw_response: { mock: true, refundId },
    };
  }

  async verifyWebhook(payload: Record<string, unknown>): Promise<WebhookValidationResult> {
    const statusStr = typeof payload.status === "string" ? payload.status : "";
    const isSuccess = statusStr !== "failed" && statusStr !== "cancelled";
    const eventId = typeof payload.event_id === "string" ? payload.event_id : `evt_${Date.now()}`;
    const eventType = typeof payload.event_type === "string" ? payload.event_type : "PAYMENT_SUCCESS";
    const orderId = typeof payload.order_id === "string" ? payload.order_id : undefined;
    const trxId = typeof payload.trx_id === "string" ? payload.trx_id : `TRX_${Date.now().toString().slice(-6)}`;
    const amountVal =
      typeof payload.amount === "number"
        ? payload.amount
        : typeof payload.amount === "string" && payload.amount.trim() !== ""
          ? parseFloat(payload.amount)
          : undefined;
    const currency = typeof payload.currency === "string" ? payload.currency : "BDT";

    return {
      is_valid: true,
      event_id: eventId,
      event_type: eventType,
      order_id: orderId,
      gateway_transaction_id: trxId,
      status: isSuccess ? "SUCCESS" : "FAILED",
      amount: amountVal,
      currency,
      raw_payload: payload,
    };
  }
}
