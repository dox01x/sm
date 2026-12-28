/**
 * Payment Gateway Manager & Unified Registry
 */

import { PaymentGatewayType } from "./types";
import { BkashGateway } from "./gateways/bkash";
import { SSLCommerzGateway } from "./gateways/sslcommerz";
import { MockSandboxGateway } from "./gateways/mock-sandbox";

export class PaymentGatewayManager {
  private static bkashInstance: BkashGateway | null = null;
  private static sslInstance: SSLCommerzGateway | null = null;
  private static mockInstance: MockSandboxGateway | null = null;

  public static getBkash(): BkashGateway {
    if (!this.bkashInstance) {
      this.bkashInstance = new BkashGateway();
    }
    return this.bkashInstance;
  }

  public static getSSLCommerz(): SSLCommerzGateway {
    if (!this.sslInstance) {
      this.sslInstance = new SSLCommerzGateway();
    }
    return this.sslInstance;
  }

  public static getMockSandbox(): MockSandboxGateway {
    if (!this.mockInstance) {
      this.mockInstance = new MockSandboxGateway();
    }
    return this.mockInstance;
  }

  /**
   * The mock/sandbox adapter must never be resolvable in production unless
   * explicitly opted into via PAYMENT_MOCK_ENABLED. Otherwise anyone could forge
   * "successful" payments against unauthenticated payment endpoints.
   */
  public static isMockAllowed(): boolean {
    return (
      process.env.NODE_ENV === "development" ||
      process.env.NODE_ENV === "test" ||
      process.env.PAYMENT_MOCK_ENABLED === "true"
    );
  }

  /**
   * Returns online gateways that can currently accept checkout requests.
   * In production, only gateways with valid credentials are returned so UIs
   * never expose dead checkout buttons.
   */
  public static getAvailableOnlineGateways(): Array<"sslcommerz" | "bkash"> {
    const mockAllowed = this.isMockAllowed();
    const gateways: Array<"sslcommerz" | "bkash"> = [];
    if (this.getSSLCommerz().isConfigured() || mockAllowed) {
      gateways.push("sslcommerz");
    }
    if (this.getBkash().isConfigured() || mockAllowed) {
      gateways.push("bkash");
    }
    return gateways;
  }

  public static resolveGateway(gatewayType?: string) {
    const type = (gatewayType || "counter").toLowerCase().trim();

    if (type === "bkash") {
      const bkash = this.getBkash();
      if (bkash.isConfigured()) {
        return { type: "bkash" as PaymentGatewayType, adapter: bkash };
      }
      if (this.isMockAllowed()) {
        return { type: "mock_sandbox" as PaymentGatewayType, adapter: this.getMockSandbox() };
      }
      throw new Error('Payment gateway "bkash" is not configured');
    }

    if (type === "sslcommerz") {
      const ssl = this.getSSLCommerz();
      if (ssl.isConfigured()) {
        return { type: "sslcommerz" as PaymentGatewayType, adapter: ssl };
      }
      if (this.isMockAllowed()) {
        return { type: "mock_sandbox" as PaymentGatewayType, adapter: this.getMockSandbox() };
      }
      throw new Error('Payment gateway "sslcommerz" is not configured');
    }

    if (type === "mock_sandbox" || type === "mock") {
      if (this.isMockAllowed()) {
        return { type: "mock_sandbox" as PaymentGatewayType, adapter: this.getMockSandbox() };
      }
      throw new Error("Mock sandbox gateway is disabled in production");
    }

    if (type === "counter") {
      throw new Error('Offline "counter" payments do not use an online gateway adapter');
    }

    throw new Error(`Unsupported or unimplemented payment gateway: "${type}"`);
  }
}
