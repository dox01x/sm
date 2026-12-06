import assert from "node:assert/strict";
import {
  generateSixDigitOtp,
  hashPortalOtp,
  verifyPortalOtpHash,
} from "../../src/lib/portal-otp";
import { maskEmailAddress, sendPortalOtpEmail } from "../../src/lib/email-gateway";
import { verifyTurnstileToken } from "../../src/lib/turnstile";

async function runTests() {
  console.log("\n==============================================================================");
  console.log("🔐 SECURITY (EMAIL OTP + CLOUDFLARE TURNSTILE) UNIT TESTS");
  console.log("==============================================================================\n");

  // 1. Portal Email OTP generation, hashing & timing-safe verification
  {
    const otp = generateSixDigitOtp();
    assert.match(otp, /^\d{6}$/, "OTP must be exactly 6 numeric digits");

    const challengeId = "11111111-1111-4111-8111-111111111111";
    const hash = hashPortalOtp(challengeId, otp);
    assert.equal(hash.length, 64, "HMAC-SHA256 hex digest must be 64 chars");

    assert.equal(verifyPortalOtpHash(challengeId, otp, hash), true, "Matching OTP must verify");
    assert.equal(
      verifyPortalOtpHash(challengeId, "000000" === otp ? "999999" : "000000", hash),
      false,
      "Wrong OTP must fail verification"
    );
    assert.equal(
      verifyPortalOtpHash("22222222-2222-4222-8222-222222222222", otp, hash),
      false,
      "OTP bound to different challengeId must fail verification"
    );
    assert.equal(
      verifyPortalOtpHash(challengeId, "12345", hash),
      false,
      "Non-6-digit OTP must fail verification"
    );
    console.log("  ✔ [PASS] Portal Email OTP generation, HMAC binding, and constant-time verification");
  }

  // 2. Email masking & mock dispatch
  {
    assert.equal(maskEmailAddress("guardian@example.com"), "gu***n@example.com");
    assert.equal(maskEmailAddress("ab@madrasah.org"), "a***@madrasah.org");

    const prevGw = process.env.EMAIL_GATEWAY;
    process.env.EMAIL_GATEWAY = "none";
    const res = await sendPortalOtpEmail({
      to: "guardian@example.com",
      otp: "654321",
      studentName: "Abdullah",
      schoolName: "Basurhat Model Madrasah",
    });
    process.env.EMAIL_GATEWAY = prevGw;
    assert.equal(res.success, true, "Mock email gateway should succeed in test/dev");
    assert.equal(res.mocked, true, "Mock email gateway should mark mocked=true");
    console.log("  ✔ [PASS] Email address masking and Portal OTP email dispatch");
  }

  // 3. Turnstile fail-closed / graceful-skip behavior
  {
    const prevSecret = process.env.TURNSTILE_SECRET;
    const prevReq = process.env.TURNSTILE_REQUIRED;

    delete process.env.TURNSTILE_SECRET;
    delete process.env.TURNSTILE_REQUIRED;
    const skipped = await verifyTurnstileToken({ token: null, expectedAction: "portal_otp_request" });
    assert.equal(skipped.ok, true);
    assert.equal(skipped.skipped, true);

    process.env.TURNSTILE_REQUIRED = "true";
    const origConsoleError = console.error;
    console.error = () => {};
    let misconfigured: Awaited<ReturnType<typeof verifyTurnstileToken>>;
    try {
      misconfigured = await verifyTurnstileToken({ token: "abc", expectedAction: "staff_login" });
    } finally {
      console.error = origConsoleError;
    }
    assert.equal(misconfigured.ok, false, "Must fail closed when TURNSTILE_REQUIRED=true and secret missing");

    process.env.TURNSTILE_SECRET = "test-secret";
    const missingToken = await verifyTurnstileToken({ token: "", expectedAction: "staff_login" });
    assert.equal(missingToken.ok, false, "Must reject empty token when secret is configured");

    if (prevSecret === undefined) delete process.env.TURNSTILE_SECRET;
    else process.env.TURNSTILE_SECRET = prevSecret;
    if (prevReq === undefined) delete process.env.TURNSTILE_REQUIRED;
    else process.env.TURNSTILE_REQUIRED = prevReq;

    console.log("  ✔ [PASS] Cloudflare Turnstile server verification guards");
  }

  console.log("\n✔ ALL SECURITY (EMAIL OTP + TURNSTILE) TESTS PASSED!\n");
}

export const ready = runTests();
