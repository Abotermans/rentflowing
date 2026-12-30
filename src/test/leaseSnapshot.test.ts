import { beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ single: vi.fn(), eq: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ select: () => {
    const query = { eq: (field: string, value: string) => { mock.eq(field, value); return query; }, single: mock.single };
    return query;
  } }) },
}));
import { loadLeaseSnapshot } from "@/lib/repo";

describe("scoped lease refresh", () => {
  beforeEach(() => { mock.single.mockReset(); mock.eq.mockClear(); });
  it("loads the server lease version in the requested portfolio", async () => {
    mock.single.mockResolvedValue({ data: { id: "lease-1", portfolio_id: "portfolio-1", lifecycle_stage: "signed", updated_at: "2026-11-19T10:00:00Z" }, error: null });
    expect(await loadLeaseSnapshot("lease-1", "portfolio-1")).toMatchObject({ lifecycleStage: "signed", updatedAt: "2026-11-19T10:00:00Z" });
    expect(mock.eq.mock.calls).toEqual([["id", "lease-1"], ["portfolio_id", "portfolio-1"]]);
  });
  it.each([null, { id: "other", portfolio_id: "portfolio-1", updated_at: "2026-11-19" }, { id: "lease-1", portfolio_id: "other", updated_at: "2026-11-19" }, { id: "lease-1", portfolio_id: "portfolio-1" }])("rejects an unconfirmed snapshot", async data => {
    mock.single.mockResolvedValue({ data, error: null });
    await expect(loadLeaseSnapshot("lease-1", "portfolio-1")).rejects.toThrow("did not confirm");
  });
  it("propagates a failed read without pretending the lease is current", async () => {
    mock.single.mockResolvedValue({ data: null, error: { message: "Connection lost" } });
    await expect(loadLeaseSnapshot("lease-1", "portfolio-1")).rejects.toThrow("Connection lost");
  });
});
