import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  bolehBacaAssessment,
  bolehHapusAssessment,
  bolehUbahAssessment,
  type PenggunaSesi,
} from '@/lib/rbac';

const mockAmbilSesi = vi.fn();
const mockFindUnique = vi.fn();
const mockUpdate = vi.fn();
const mockDelete = vi.fn();

vi.mock('@/lib/auth', () => ({
  auth: {
    api: {
      getSession: vi.fn(),
    },
  },
  ambilSesi: (...args: unknown[]) => mockAmbilSesi(...args),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    assessment: {
      findUnique: (...args: unknown[]) => mockFindUnique(...args),
      update: (...args: unknown[]) => mockUpdate(...args),
      delete: (...args: unknown[]) => mockDelete(...args),
    },
  },
}));

import { DELETE, GET, PATCH } from '@/app/api/v1/assessments/[id]/route';

const userA: PenggunaSesi = {
  id: 'user-a',
  email: 'a@example.com',
  name: 'User A',
  role: 'USER',
};

const auditor: PenggunaSesi = {
  id: 'auditor-1',
  email: 'auditor@example.com',
  name: 'Auditor',
  role: 'AUDITOR',
};

const admin: PenggunaSesi = {
  id: 'admin-1',
  email: 'admin@example.com',
  name: 'Admin',
  role: 'ADMIN',
};

const validId = '11111111-1111-4111-8111-111111111111';
const ctx = { params: Promise.resolve({ id: validId }) };

describe('RBAC dan Kontrol Kepemilikan Assessment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('USER dapat mengakses Assessment miliknya sendiri', async () => {
    expect(bolehBacaAssessment(userA, 'user-a')).toBe(true);

    mockAmbilSesi.mockResolvedValue({ user: userA });
    mockFindUnique.mockResolvedValue({
      id: validId,
      ssid: 'WiFi-A',
      securityProtocol: 'wpa2',
      passwordProtection: 'enabled',
      wpsEnabled: 'disabled',
      firmwareStatus: 'up-to-date',
      notes: '',
      riskLevel: 'low',
      summary: 'Aman',
      recommendations: ['Pertahankan'],
      createdAt: new Date(),
      pemilikId: 'user-a',
    });

    const res = await GET(new Request(`http://localhost/api/v1/assessments/${validId}`), ctx);
    expect(res.status).toBe(200);
  });

  it('USER ditolak (403) saat mencoba mengakses Assessment pengguna lain', async () => {
    expect(bolehBacaAssessment(userA, 'user-b')).toBe(false);

    mockAmbilSesi.mockResolvedValue({ user: userA });
    mockFindUnique.mockResolvedValue({
      id: validId,
      ssid: 'WiFi-B',
      pemilikId: 'user-b',
    });

    const res = await GET(new Request(`http://localhost/api/v1/assessments/${validId}`), ctx);
    expect(res.status).toBe(403);
  });

  it('USER ditolak (403) saat mencoba mengubah Assessment pengguna lain', async () => {
    expect(bolehUbahAssessment(userA, 'user-b')).toBe(false);

    mockAmbilSesi.mockResolvedValue({ user: userA });
    mockFindUnique.mockResolvedValue({
      pemilikId: 'user-b',
      ssid: 'WiFi-B',
      securityProtocol: 'wpa2',
      passwordProtection: 'enabled',
      wpsEnabled: 'disabled',
      firmwareStatus: 'up-to-date',
      notes: '',
    });

    const res = await PATCH(
      new Request(`http://localhost/api/v1/assessments/${validId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ssid: 'Hack' }),
      }),
      ctx,
    );
    expect(res.status).toBe(403);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('USER ditolak (403) saat mencoba menghapus Assessment pengguna lain', async () => {
    expect(bolehHapusAssessment(userA, 'user-b')).toBe(false);

    mockAmbilSesi.mockResolvedValue({ user: userA });
    mockFindUnique.mockResolvedValue({
      id: validId,
      pemilikId: 'user-b',
      _count: { findings: 0 },
    });

    const res = await DELETE(
      new Request(`http://localhost/api/v1/assessments/${validId}`, {
        method: 'DELETE',
      }),
      ctx,
    );
    expect(res.status).toBe(403);
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it('AUDITOR ditolak (403) saat mencoba mengubah Assessment', async () => {
    expect(bolehUbahAssessment(auditor, 'user-a')).toBe(false);

    mockAmbilSesi.mockResolvedValue({ user: auditor });
    mockFindUnique.mockResolvedValue({
      pemilikId: 'user-a',
      ssid: 'WiFi-A',
      securityProtocol: 'wpa2',
      passwordProtection: 'enabled',
      wpsEnabled: 'disabled',
      firmwareStatus: 'up-to-date',
      notes: '',
    });

    const res = await PATCH(
      new Request(`http://localhost/api/v1/assessments/${validId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ssid: 'Audit-Edit' }),
      }),
      ctx,
    );
    expect(res.status).toBe(403);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('ADMIN dapat mengakses Assessment pengguna lain', async () => {
    expect(bolehBacaAssessment(admin, 'user-a')).toBe(true);

    mockAmbilSesi.mockResolvedValue({ user: admin });
    mockFindUnique.mockResolvedValue({
      id: validId,
      ssid: 'WiFi-A',
      securityProtocol: 'wpa2',
      passwordProtection: 'enabled',
      wpsEnabled: 'disabled',
      firmwareStatus: 'up-to-date',
      notes: '',
      riskLevel: 'low',
      summary: 'Aman',
      recommendations: ['Pertahankan'],
      createdAt: new Date(),
      pemilikId: 'user-a',
    });

    const res = await GET(new Request(`http://localhost/api/v1/assessments/${validId}`), ctx);
    expect(res.status).toBe(200);
  });

  it('Pengguna tanpa session mendapatkan 401 saat mengakses API', async () => {
    mockAmbilSesi.mockResolvedValue(null);

    const res = await GET(new Request(`http://localhost/api/v1/assessments/${validId}`), ctx);
    expect(res.status).toBe(401);
  });
});
