import { describe, expect, it } from "vitest";

import {
  assertSafeObjectKey,
  InvalidRelativeObjectNameError,
  objectKeyUnderPrefix,
  relativeObjectBasename,
  toPrefixMarkerKey,
} from "@/lib/objects/keys";

describe("assertSafeObjectKey", () => {
  it("preserves a valid Unicode S3 object key", () => {
    expect(assertSafeObjectKey("reports/สรุปเดือน-01.pdf")).toBe("reports/สรุปเดือน-01.pdf");
  });

  it("rejects empty and control-character keys", () => {
    expect(() => assertSafeObjectKey("")).toThrow(/empty/i);
    expect(() => assertSafeObjectKey("reports/\u0000secret.txt")).toThrow(/control/i);
  });
});

describe("toPrefixMarkerKey", () => {
  it("adds exactly one trailing slash", () => {
    expect(toPrefixMarkerKey("reports/2026")).toBe("reports/2026/");
    expect(toPrefixMarkerKey("reports/2026/")).toBe("reports/2026/");
  });
});

describe("relativeObjectBasename", () => {
  it("returns the final path segment only", () => {
    expect(relativeObjectBasename("report.pdf")).toBe("report.pdf");
    expect(relativeObjectBasename("2026/Q1/report.pdf")).toBe("report.pdf");
    expect(relativeObjectBasename("/nested/report.pdf")).toBe("report.pdf");
  });

  it("rejects empty names", () => {
    expect(() => relativeObjectBasename("")).toThrow(InvalidRelativeObjectNameError);
    expect(() => relativeObjectBasename("  ")).toThrow(InvalidRelativeObjectNameError);
  });
});

describe("objectKeyUnderPrefix", () => {
  it("joins a basename under a slash-terminated prefix", () => {
    expect(objectKeyUnderPrefix("reports/2026/Q1/", "invoice.pdf")).toBe("reports/2026/Q1/invoice.pdf");
  });

  it("adds a trailing slash when the listing prefix is missing one", () => {
    expect(objectKeyUnderPrefix("reports/2026/Q1", "invoice.pdf")).toBe("reports/2026/Q1/invoice.pdf");
  });

  it("strips nested path input to avoid duplicating folder segments", () => {
    expect(objectKeyUnderPrefix("reports/2026/Q1/", "2026/Q1/invoice.pdf")).toBe("reports/2026/Q1/invoice.pdf");
    expect(objectKeyUnderPrefix("reports/2026/Q1/", "reports/2026/Q1/invoice.pdf")).toBe("reports/2026/Q1/invoice.pdf");
  });

  it("stores a root upload without a prefix", () => {
    expect(objectKeyUnderPrefix("", "readme.txt")).toBe("readme.txt");
  });
});