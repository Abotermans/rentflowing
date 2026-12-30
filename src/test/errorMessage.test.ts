import { describe, expect, it } from "vitest";
import { errorMessage } from "@/lib/errorMessage";

describe("persistence error messages", () => {
  it("retains native and structured database errors", () => {
    expect(errorMessage(new Error("Connection failed"), "Retry")).toBe("Connection failed");
    expect(errorMessage({ message: "Tenant changed. Reload and retry.", code: "40001" }, "Retry"))
      .toBe("Tenant changed. Reload and retry.");
  });

  it.each([null, undefined, {}, { message: " " }, { message: 42 }, "unknown"])(
    "uses a readable fallback for unrecognized errors: %j", error => {
      expect(errorMessage(error, "Please retry")).toBe("Please retry");
    },
  );
});
