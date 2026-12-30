import { describe, expect, it } from "vitest";
import { formatDate, formatTimestampDate } from "@/lib/formatters";

describe("audit date display in the property's time zone", () => {
  const instant = "2026-11-19T23:15:11.912804+00:00";
  it("renders Brussels timestamps on the next calendar day near midnight", () => {
    expect(formatTimestampDate(instant, { countryCode: "BE", timeZone: "Europe/Brussels" })).toBe("20/11/2026");
  });
  it("does not shift the same instant to the next day for a London property", () => {
    expect(formatTimestampDate(instant, { countryCode: "GB" })).toBe("19/11/2026");
  });
  it("honors a property's explicitly configured zone over the country default", () => {
    expect(formatTimestampDate(instant, { countryCode: "BE", timeZone: "Europe/London" })).toBe("19/11/2026");
  });
  it("keeps legacy date-only audit values and contractual dates unchanged", () => {
    expect(formatTimestampDate("2026-11-19", { countryCode: "GB", timeZone: "America/Los_Angeles" })).toBe("19/11/2026");
    expect(formatDate(instant)).toBe("19/11/2026");
    expect(formatDate("2026-11-20")).toBe("20/11/2026");
  });
  it.each([null, undefined, "", "invalid timestamp"])("handles missing or malformed audit timestamps (%s)", value => {
    expect(formatTimestampDate(value)).toBe("—");
  });
});
