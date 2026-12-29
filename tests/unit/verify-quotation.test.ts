import { describe, expect, it } from "vitest";
import { verifyQuotation } from "@/server/evidence/verify-quotation";

describe("verifyQuotation", () => {
  const sampleRequest =
    "We need five main pages: Home, Services, Our Dentists, Patient Resources, and Contact.\nPatients must be able to book an appointment online and receive an automated confirmation email.";

  it("matches an exact quotation and returns accurate character offsets", () => {
    const quote = "Patients must be able to book an appointment online";
    const span = verifyQuotation(sampleRequest, quote);

    expect(span.verified).toBe(true);
    expect(span.matchType).toBe("exact");
    expect(sampleRequest.slice(span.start, span.end)).toBe(quote);
  });

  it("matches across collapsed whitespace and smart quotes while preserving source offsets", () => {
    const quote = "“We need five main pages:  Home, Services”";
    const span = verifyQuotation(sampleRequest, quote);

    expect(span.verified).toBe(true);
    expect(span.matchType).toBe("normalized");
    expect(span.start).toBe(0);
    expect(sampleRequest.slice(span.start, span.end)).toBe(
      "We need five main pages: Home, Services"
    );
  });

  it("returns verified: false for fabricated or altered quotations", () => {
    const span = verifyQuotation(
      sampleRequest,
      "Patients must pay invoices online via Stripe"
    );

    expect(span.verified).toBe(false);
    expect(span.matchType).toBe("not_found");
    expect(span.start).toBe(-1);
    expect(span.end).toBe(-1);
  });

  it("returns verified: false for blank quotations", () => {
    const span = verifyQuotation(sampleRequest, "   ");
    expect(span.verified).toBe(false);
    expect(span.matchType).toBe("not_found");
  });
});
