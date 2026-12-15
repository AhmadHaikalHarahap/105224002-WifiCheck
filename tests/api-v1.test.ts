import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockAmbilSesi = vi.fn();
const mockFindMany = vi.fn();
const mockCount = vi.fn();
const mockCreate = vi.fn();
const mockFindUnique = vi.fn();
const mockUpdate = vi.fn();
const mockDelete = vi.fn();
const mockTransaction = vi.fn();
const mockCariCve = vi.fn();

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
    $transaction: (...args: unknown[]) => mockTransaction(...args),
    assessment: {
      findMany: (...args: unknown[]) => mockFindMany(...args),
      count: (...args: unknown[]) => mockCount(...args),
      create: (...args: unknown[]) => mockCreate(...args),
      findUnique: (...args: unknown[]) => mockFindUnique(...args),
      update: (...args: unknown[]) => mockUpdate(...args),
      delete: (...args: unknown[]) => mockDelete(...args),
    },
  },
}));

vi.mock('@/lib/integrations/nvd-cve', () => ({
  cariCvePerangkat: (...args: unknown[]) => mockCariCve(...args),
}));

import { GET as listAssessments, POST as createAssessment } from '@/app/api/v1/assessments/route';
import {
  DELETE as deleteAssessment,
  GET as getAssessment,
  PATCH as patchAssessment,
} from '@/app/api/v1/assessments/[id]/route';
import { GET as listFindings } from '@/app/api/v1/assessments/[id]/findings/route';
import { GET as lookupNvd } from '@/app/api/v1/integrations/nvd/route';

const userA = {
  id: 'user-a',
  email: 'a@example.com',
  name: 'User A',
  role: 'USER',
};

const auditor = {
  id: 'auditor-1',
  email: 'auditor@example.com',
  name: 'Auditor',
  role: 'AUDITOR',
};

const validId = '11111111-1111-4111-8111-111111111111';
const ctx = { params: Promise.resolve({ id: validId }) };

async function expectProblemDetails(res: Response, status: number) {
  expect(res.status).toBe(status);
  expect(res.headers.get('Content-Type')).toContain('application/problem+json');
  const body = (await res.json()) as Record<string, unknown>;
  expect(body.type).toBe('about:blank');
  expect(typeof body.title).toBe('string');
  expect(body.status).toBe(status);
  expect(typeof body.detail).toBe('string');
  return body;
}

describe('REST API v1 & RFC 9457 Problem Details', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ENCRYPTION_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  });

  describe('GET /api/v1/assessments', () => {
    it('mengembalikan 200 dan daftar assessment milik USER tanpa membocorkan *_enc', async () => {
      mockAmbilSesi.mockResolvedValue({ user: userA });
      mockTransaction.mockResolvedValue([
        [
          {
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
          },
        ],
        1,
      ]);

      const req = new NextRequest('http://localhost/api/v1/assessments?page=1&limit=10');
      const res = await listAssessments(req);

      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        data: Array<Record<string, unknown>>;
        meta: { total: number };
      };
      expect(body.data).toHaveLength(1);
      expect(body.data[0].ssid).toBe('WiFi-A');
      expect(body.data[0].ssid_enc).toBeUndefined();
      expect(body.meta.total).toBe(1);
    });

    it('mengembalikan 401 RFC 9457 jika tanpa session', async () => {
      mockAmbilSesi.mockResolvedValue(null);
      const res = await listAssessments(new NextRequest('http://localhost/api/v1/assessments'));
      await expectProblemDetails(res, 401);
    });

    it('mengembalikan 400 RFC 9457 jika parameter limit tidak valid', async () => {
      mockAmbilSesi.mockResolvedValue({ user: userA });
      const res = await listAssessments(
        new NextRequest('http://localhost/api/v1/assessments?limit=999'),
      );
      await expectProblemDetails(res, 400);
    });
  });

  describe('POST /api/v1/assessments', () => {
    it('mengembalikan 201 saat USER membuat assessment valid', async () => {
      mockAmbilSesi.mockResolvedValue({ user: userA });
      mockCreate.mockImplementation(async ({ data }) => ({
        id: data.id,
        ssid_enc: data.ssid_enc,
        securityProtocol_enc: data.securityProtocol_enc,
        passwordProtection_enc: data.passwordProtection_enc,
        wpsEnabled_enc: data.wpsEnabled_enc,
        firmwareStatus_enc: data.firmwareStatus_enc,
        notes_enc: data.notes_enc,
        summary_enc: data.summary_enc,
        recommendations_enc: data.recommendations_enc,
        riskLevel: data.riskLevel,
        createdAt: new Date(),
      }));

      const req = new Request('http://localhost/api/v1/assessments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ssid: 'WiFi-Baru',
          securityProtocol: 'wpa2',
          passwordProtection: 'enabled',
          wpsEnabled: 'disabled',
          firmwareStatus: 'up-to-date',
          notes: 'Catatan uji',
        }),
      });

      const res = await createAssessment(req);
      expect(res.status).toBe(201);
      expect(res.headers.get('Location')).toMatch(/^\/api\/v1\/assessments\//);
    });

    it('mengembalikan 403 RFC 9457 saat AUDITOR mencoba membuat assessment', async () => {
      mockAmbilSesi.mockResolvedValue({ user: auditor });
      const req = new Request('http://localhost/api/v1/assessments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ssid: 'WiFi-Audit' }),
      });

      const res = await createAssessment(req);
      await expectProblemDetails(res, 403);
    });

    it('mengembalikan 422 RFC 9457 saat payload tidak valid', async () => {
      mockAmbilSesi.mockResolvedValue({ user: userA });
      const req = new Request('http://localhost/api/v1/assessments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ssid: '' }),
      });

      const res = await createAssessment(req);
      await expectProblemDetails(res, 422);
    });
  });

  describe('GET /api/v1/assessments/[id]', () => {
    it('mengembalikan 400 RFC 9457 jika id bukan UUID', async () => {
      mockAmbilSesi.mockResolvedValue({ user: userA });
      const res = await getAssessment(
        new Request('http://localhost/api/v1/assessments/bukan-uuid'),
        { params: Promise.resolve({ id: 'bukan-uuid' }) },
      );
      await expectProblemDetails(res, 400);
    });

    it('mengembalikan 404 RFC 9457 jika assessment tidak ditemukan', async () => {
      mockAmbilSesi.mockResolvedValue({ user: userA });
      mockFindUnique.mockResolvedValue(null);

      const res = await getAssessment(
        new Request(`http://localhost/api/v1/assessments/${validId}`),
        ctx,
      );
      await expectProblemDetails(res, 404);
    });
  });

  describe('PATCH /api/v1/assessments/[id]', () => {
    it('mengembalikan 200 saat USER pemilik mengubah assessment', async () => {
      mockAmbilSesi.mockResolvedValue({ user: userA });
      mockFindUnique.mockResolvedValue({
        id: validId,
        pemilikId: 'user-a',
        ssid: 'WiFi-Lama',
        securityProtocol: 'wpa2',
        passwordProtection: 'enabled',
        wpsEnabled: 'disabled',
        firmwareStatus: 'up-to-date',
        notes: '',
        summary: 'Ringkasan',
        recommendations: ['Rec 1'],
      });
      mockUpdate.mockImplementation(async ({ data }) => ({
        id: validId,
        ssid_enc: data.ssid_enc,
        securityProtocol_enc: data.securityProtocol_enc,
        passwordProtection_enc: data.passwordProtection_enc,
        wpsEnabled_enc: data.wpsEnabled_enc,
        firmwareStatus_enc: data.firmwareStatus_enc,
        notes_enc: data.notes_enc,
        summary_enc: data.summary_enc,
        recommendations_enc: data.recommendations_enc,
        riskLevel: data.riskLevel,
        createdAt: new Date(),
      }));

      const res = await patchAssessment(
        new Request(`http://localhost/api/v1/assessments/${validId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ssid: 'WiFi-Baru' }),
        }),
        ctx,
      );
      expect(res.status).toBe(200);
    });

    it('mengembalikan 404 RFC 9457 jika assessment tidak ditemukan', async () => {
      mockAmbilSesi.mockResolvedValue({ user: userA });
      mockFindUnique.mockResolvedValue(null);

      const res = await patchAssessment(
        new Request(`http://localhost/api/v1/assessments/${validId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ssid: 'WiFi-Baru' }),
        }),
        ctx,
      );
      await expectProblemDetails(res, 404);
    });
  });

  describe('DELETE /api/v1/assessments/[id]', () => {
    it('mengembalikan 204 saat USER pemilik menghapus assessment tanpa temuan manual', async () => {
      mockAmbilSesi.mockResolvedValue({ user: userA });
      mockFindUnique.mockResolvedValue({
        id: validId,
        pemilikId: 'user-a',
        _count: { findings: 0 },
      });
      mockDelete.mockResolvedValue({ id: validId });

      const res = await deleteAssessment(
        new Request(`http://localhost/api/v1/assessments/${validId}`, {
          method: 'DELETE',
        }),
        ctx,
      );
      expect(res.status).toBe(204);
    });

    it('mengembalikan 409 RFC 9457 jika assessment masih memiliki temuan manual', async () => {
      mockAmbilSesi.mockResolvedValue({ user: userA });
      mockFindUnique.mockResolvedValue({
        id: validId,
        pemilikId: 'user-a',
        _count: { findings: 2 },
      });

      const res = await deleteAssessment(
        new Request(`http://localhost/api/v1/assessments/${validId}`, {
          method: 'DELETE',
        }),
        ctx,
      );
      await expectProblemDetails(res, 409);
    });
  });

  describe('GET /api/v1/assessments/[id]/findings', () => {
    it('mengembalikan 200 saat AUDITOR membaca findings', async () => {
      mockAmbilSesi.mockResolvedValue({ user: auditor });
      mockFindUnique.mockResolvedValue({
        pemilikId: 'user-a',
        findings: [
          {
            id: 'f-1',
            assessmentId: validId,
            title: 'WPS aktif',
            description: 'Deskripsi temuan',
            severity: 'medium',
            isManual: false,
          },
        ],
      });

      const res = await listFindings(
        new Request(`http://localhost/api/v1/assessments/${validId}/findings`),
        ctx,
      );
      expect(res.status).toBe(200);
    });

    it('mengembalikan 403 RFC 9457 saat USER lain membaca findings', async () => {
      mockAmbilSesi.mockResolvedValue({ user: userA });
      mockFindUnique.mockResolvedValue({
        pemilikId: 'user-b',
        findings: [],
      });

      const res = await listFindings(
        new Request(`http://localhost/api/v1/assessments/${validId}/findings`),
        ctx,
      );
      await expectProblemDetails(res, 403);
    });
  });

  describe('GET /api/v1/integrations/nvd', () => {
    it('mengembalikan 200 saat pengguna terautentikasi mencari CVE', async () => {
      mockAmbilSesi.mockResolvedValue({ user: userA });
      mockCariCve.mockResolvedValue({
        status: 'not_found',
        query: 'TP-Link Archer C6',
        cves: [],
        message: 'Tidak ditemukan CVE.',
        recommendations: [],
      });

      const res = await lookupNvd(
        new NextRequest('http://localhost/api/v1/integrations/nvd?vendor=TP-Link&model=Archer%20C6'),
      );
      expect(res.status).toBe(200);
    });

    it('mengembalikan 401 RFC 9457 jika tanpa session', async () => {
      mockAmbilSesi.mockResolvedValue(null);
      const res = await lookupNvd(
        new NextRequest('http://localhost/api/v1/integrations/nvd?vendor=TP-Link'),
      );
      await expectProblemDetails(res, 401);
    });
  });
});
