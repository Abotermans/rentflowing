import type { Lease } from "@/types";
import { parseNonNegativeMoney } from "@/lib/validation";

/** The editor has one primary tenant, not a separate invoicing contact. */
export function leaseTenantFields({ primaryTenantId, coTenantIds }: Pick<Lease, "primaryTenantId" | "coTenantIds">) {
  return {
    tenantIds: [primaryTenantId, ...coTenantIds].filter(Boolean),
    billingTenantId: primaryTenantId,
  };
}

export function leaseDepositInput(raw: string) {
  const amount = parseNonNegativeMoney(raw);
  if (!raw.trim() || (amount !== null && amount <= 9_999_999_999.99)) {
    return { amount, error: null };
  }
  return {
    amount: null,
    error: raw.trim().startsWith("-")
      ? "validation.guarantee.nonNegativeAmount" as const
      : "validation.guarantee.invalidAmount" as const,
  };
}
