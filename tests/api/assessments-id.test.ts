import { beforeEach, afterAll, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));

import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { GET, PATCH, DELETE } from "@/app/api/v1/assessments/[id]/route";

const ID_TIDAK_ADA = "00000000-0000-4000-8000-000000000000";
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

describe("/api/v1/assessments/[id]", () => {
  let idTersimpan = "";

  beforeEach(async () => {
    vi.clearAllMocks();
    await prisma.assessment.deleteMany();
    const created = await prisma.assessment.create({
      data: {
        ssid: "Lab-WiFi-Detail",
        securityProtocol: "wpa2",
        passwordProtection: "enabled",
        wpsEnabled: "disabled",
        firmwareStatus: "up-to-date",
        notes: "Catatan awal",
        riskLevel: "low",
        summary: "Konfigurasi aman.",
        recommendations: ["Pertahankan konfigurasi saat ini."],
      },
    });
    idTersimpan = created.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("GET mengembalikan 200 untuk id yang ada", async () => {
    const res = await GET(
      new Request(`http://localhost:3000/api/v1/assessments/${idTersimpan}`),
      ctx(idTersimpan),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.id).toBe(idTersimpan);
    expect(body.ssid).toBe("Lab-WiFi-Detail");
  });

  it("GET mengembalikan 404 untuk id yang tidak ada", async () => {
    const res = await GET(
      new Request(`http://localhost:3000/api/v1/assessments/${ID_TIDAK_ADA}`),
      ctx(ID_TIDAK_ADA),
    );

    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
  });

  it("PATCH mengembalikan 200, memperbarui data, dan memanggil revalidateTag", async () => {
    const req = new Request(
      `http://localhost:3000/api/v1/assessments/${idTersimpan}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ssid: "Lab-WiFi-Baru" }),
      },
    );

    const res = await PATCH(req, ctx(idTersimpan));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.ssid).toBe("Lab-WiFi-Baru");
    expect(revalidateTag).toHaveBeenCalledWith("assessment", "max");
  });

  it("PATCH mengembalikan 422 untuk payload tidak valid tanpa revalidateTag", async () => {
    const req = new Request(
      `http://localhost:3000/api/v1/assessments/${idTersimpan}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      },
    );

    const res = await PATCH(req, ctx(idTersimpan));

    expect(res.status).toBe(422);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("DELETE mengembalikan 204 lalu GET mengembalikan 404", async () => {
    const resDel = await DELETE(
      new Request(`http://localhost:3000/api/v1/assessments/${idTersimpan}`, {
        method: "DELETE",
      }),
      ctx(idTersimpan),
    );

    expect(resDel.status).toBe(204);
    expect(revalidateTag).toHaveBeenCalledWith("assessment", "max");

    const resGet = await GET(
      new Request(`http://localhost:3000/api/v1/assessments/${idTersimpan}`),
      ctx(idTersimpan),
    );
    expect(resGet.status).toBe(404);
  });

  it("DELETE mengembalikan 404 untuk id yang tidak ada tanpa revalidateTag", async () => {
    const res = await DELETE(
      new Request(`http://localhost:3000/api/v1/assessments/${ID_TIDAK_ADA}`, {
        method: "DELETE",
      }),
      ctx(ID_TIDAK_ADA),
    );

    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(revalidateTag).not.toHaveBeenCalled();
  });
});
