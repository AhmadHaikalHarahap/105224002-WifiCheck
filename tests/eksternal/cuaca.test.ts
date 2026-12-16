import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ambilCuaca } from "@/lib/eksternal/cuaca";

function stubFetch(fn: typeof fetch) {
  const mock = vi.fn(fn);
  vi.stubGlobal("fetch", mock);
  return mock;
}

describe("ambilCuaca", () => {
  it("mengembalikan data cuaca saat respons valid dan menyertakan current=temperature_2m", async () => {
    const fetchMock = stubFetch(async () =>
      Response.json({
        current: {
          time: "2026-10-16T15:30",
          temperature_2m: 31.2,
        },
      }),
    );

    const hasil = await ambilCuaca();

    expect(hasil).toEqual({ suhuC: 31.2, waktu: "2026-10-16T15:30" });
    const urlDipanggil = String(fetchMock.mock.calls[0]?.[0]);
    expect(urlDipanggil).toContain("current=temperature_2m");
  });

  it("mengembalikan null saat status HTTP 503", async () => {
    stubFetch(async () => new Response("Service Unavailable", { status: 503 }));

    const hasil = await ambilCuaca();

    expect(hasil).toBeNull();
  });

  it("mengembalikan null saat format respons berubah", async () => {
    stubFetch(async () =>
      Response.json({
        current: {
          temp: "panas",
        },
      }),
    );

    const hasil = await ambilCuaca();

    expect(hasil).toBeNull();
  });

  it("mengembalikan null saat fetch melempar TimeoutError", async () => {
    stubFetch(async () => {
      throw new DOMException("habis", "TimeoutError");
    });

    const hasil = await ambilCuaca();

    expect(hasil).toBeNull();
  });
});
