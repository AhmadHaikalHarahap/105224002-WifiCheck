import { beforeEach, afterAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));

import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { GET, POST } from "@/app/api/v1/assessments/route";

describe("/api/v1/assessments", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await prisma.assessment.deleteMany();
    await prisma.assessment.create({
      data: {
        ssid: "Lab-WiFi-01",
        securityProtocol: "wpa2",
        passwordProtection: "enabled",
        wpsEnabled: "disabled",
        firmwareStatus: "up-to-date",
        notes: "Data sintetis awal",
        riskLevel: "low",
        summary: "Konfigurasi aman.",
        recommendations: ["Pertahankan konfigurasi saat ini."],
      },
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("GET mengembalikan 200 dengan satu data dan metadata paginasi", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/assessments");
    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toHaveLength(1);
    expect(body.data[0].ssid).toBe("Lab-WiFi-01");
    expect(body.meta).toEqual({
      page: 1,
      limit: 10,
      total: 1,
      totalPages: 1,
    });
  });

  it("GET mengembalikan 400 Problem Details bila parameter kueri tidak valid", async () => {
    const req = new NextRequest(
      "http://localhost:3000/api/v1/assessments?limit=0",
    );
    const res = await GET(req);

    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
  });

  it("POST mengembalikan 201 dengan header Location dan memanggil revalidateTag", async () => {
    const req = new Request("http://localhost:3000/api/v1/assessments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ssid: "Kampus-Guest",
        securityProtocol: "wpa3",
        passwordProtection: "enabled",
        wpsEnabled: "disabled",
        firmwareStatus: "up-to-date",
        notes: "Uji POST",
      }),
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(res.headers.get("location")).toMatch(
      /^\/api\/v1\/assessments\/[0-9a-f-]+$/i,
    );
    expect(body.ssid).toBe("Kampus-Guest");
    expect(revalidateTag).toHaveBeenCalledWith("assessment", "max");
  });

  it.each([
    {
      nama: "JSON rusak",
      body: "{bukan-json",
      statusHarapan: 400,
    },
    {
      nama: "field wajib kosong",
      body: JSON.stringify({
        ssid: "",
        securityProtocol: "wpa2",
        passwordProtection: "enabled",
        wpsEnabled: "disabled",
        firmwareStatus: "up-to-date",
      }),
      statusHarapan: 422,
    },
    {
      nama: "nilai enum di luar pilihan",
      body: JSON.stringify({
        ssid: "WiFi-Test",
        securityProtocol: "wpa99",
        passwordProtection: "enabled",
        wpsEnabled: "disabled",
        firmwareStatus: "up-to-date",
      }),
      statusHarapan: 422,
    },
  ])(
    "POST galat ($nama) mengembalikan $statusHarapan Problem Details tanpa revalidateTag",
    async ({ body, statusHarapan }) => {
      const req = new Request("http://localhost:3000/api/v1/assessments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      });

      const res = await POST(req);

      expect(res.status).toBe(statusHarapan);
      expect(res.headers.get("content-type")).toContain(
        "application/problem+json",
      );
      expect(revalidateTag).not.toHaveBeenCalled();
    },
  );
});
