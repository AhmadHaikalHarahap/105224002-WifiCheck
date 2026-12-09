import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/eksternal/cuaca", () => ({
  ambilCuaca: vi.fn(),
}));

import { ambilCuaca } from "@/lib/eksternal/cuaca";
import { GET } from "@/app/api/v1/cuaca/route";

describe("GET /api/v1/cuaca", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("mengembalikan 200 dengan Cache-Control no-store dan body sesuai nilai tiruan", async () => {
    vi.mocked(ambilCuaca).mockResolvedValue({
      suhuC: 31.2,
      waktu: "2026-10-16T15:30",
    });

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(body).toEqual({
      suhuC: 31.2,
      waktu: "2026-10-16T15:30",
    });
  });

  it("mengembalikan 503 dengan Content-Type application/problem+json saat layanan gagal", async () => {
    vi.mocked(ambilCuaca).mockResolvedValue(null);

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(503);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(body.status).toBe(503);
    expect(body.title).toBe("Service Unavailable");
  });
});
