import { PaymentMode } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { validatePaymentReference } from "../src/tools/store.js";

describe("payment reference validation", () => {
  it.each([PaymentMode.UPI, PaymentMode.CARD])("requires a reference for %s", (paymentMode) => {
    expect(() => validatePaymentReference(paymentMode)).toThrow(`A transaction reference is required for ${paymentMode} payments.`);
    expect(() => validatePaymentReference(paymentMode, "   ")).toThrow(`A transaction reference is required for ${paymentMode} payments.`);
  });

  it.each([PaymentMode.CASH, PaymentMode.KHATA])("allows %s without a reference", (paymentMode) => {
    expect(validatePaymentReference(paymentMode)).toBeUndefined();
  });

  it("trims a supplied reference", () => {
    expect(validatePaymentReference(PaymentMode.UPI, "  UPI-12345  ")).toBe("UPI-12345");
  });
});
