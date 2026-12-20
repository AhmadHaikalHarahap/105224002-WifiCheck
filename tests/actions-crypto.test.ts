import { beforeEach, describe, expect, it, vi } from 'vitest';
import { decryptAssessmentFields } from '@/lib/assessment-crypto';

const mockWajibSesiAction = vi.fn();
const mockAssessmentCreate = vi.fn();
const mockAssessmentFindUnique = vi.fn();
const mockAssessmentUpdate = vi.fn();
const mockFindingCreate = vi.fn();

const mockTransaction = vi.fn();

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

vi.mock('@/lib/rbac', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/rbac')>();
  return {
    ...actual,
    wajibSesiAction: (...args: unknown[]) => mockWajibSesiAction(...args),
  };
});

vi.mock('@/lib/prisma', () => {
  const txClient = {
    assessment: {
      create: (...args: unknown[]) => mockAssessmentCreate(...args),
      findUnique: (...args: unknown[]) => mockAssessmentFindUnique(...args),
      update: (...args: unknown[]) => mockAssessmentUpdate(...args),
    },
    finding: {
      create: (...args: unknown[]) => mockFindingCreate(...args),
    },
  };
  return {
    prisma: {
      ...txClient,
      $transaction: (...args: unknown[]) => mockTransaction(...args),
    },
  };
});

import { createAssessmentAction } from '@/app/actions/createAssessmentAction';
import { updateAssessmentAction } from '@/app/actions/updateAssessmentAction';
import { createFindingAction } from '@/app/actions/findingActions';

const userA = {
  id: 'user-a',
  email: 'a@example.com',
  name: 'User A',
  role: 'USER' as const,
};

function makeAssessmentFormData(extra?: Record<string, string>) {
  const fd = new FormData();
  fd.set('ssid', 'WiFi-Kantor');
  fd.set('securityProtocol', 'wpa2');
  fd.set('passwordProtection', 'enabled');
  fd.set('wpsEnabled', 'disabled');
  fd.set('firmwareStatus', 'up-to-date');
  fd.set('notes', 'Catatan rahasia');
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      fd.set(k, v);
    }
  }
  return fd;
}

describe('Server Actions + AES-256-GCM & RBAC', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTransaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        assessment: {
          create: (...args: unknown[]) => mockAssessmentCreate(...args),
          findUnique: (...args: unknown[]) => mockAssessmentFindUnique(...args),
          update: (...args: unknown[]) => mockAssessmentUpdate(...args),
        },
        finding: {
          create: (...args: unknown[]) => mockFindingCreate(...args),
        },
      }),
    );
    process.env.ENCRYPTION_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  });

  it('1. Create Assessment menyimpan ciphertext AES-256-GCM dan pemilikId', async () => {
    mockWajibSesiAction.mockResolvedValue(userA);
    mockAssessmentCreate.mockImplementation(async ({ data }) => ({ id: data.id }));

    const res = await createAssessmentAction(makeAssessmentFormData());
    expect(res.success).toBe(true);
    expect(mockAssessmentCreate).toHaveBeenCalledTimes(1);

    const createData = mockAssessmentCreate.mock.calls[0][0].data;
    expect(createData.pemilikId).toBe('user-a');
    expect(createData.ssid).toBeNull();
    expect(createData.notes).toBeNull();
    expect(createData.summary).toBeNull();
    expect(createData.ssid_enc).toHaveProperty('ciphertext');
    expect(createData.summary_enc).toHaveProperty('ciphertext');
    expect(createData.findings.create[0].title).toBeNull();
    expect(createData.findings.create[0].title_enc).toHaveProperty('ciphertext');
  });

  it('2. Update Assessment memperbarui ciphertext dan mempertahankan finding manual', async () => {
    const assessmentId = '11111111-1111-4111-8111-111111111111';
    mockWajibSesiAction.mockResolvedValue(userA);
    mockAssessmentFindUnique.mockResolvedValue({ pemilikId: 'user-a' });
    mockAssessmentUpdate.mockResolvedValue({ id: assessmentId });

    const res = await updateAssessmentAction(
      makeAssessmentFormData({ id: assessmentId, ssid: 'WiFi-Baru' }),
    );
    expect(res.success).toBe(true);
    expect(mockAssessmentUpdate).toHaveBeenCalledTimes(1);

    const updateData = mockAssessmentUpdate.mock.calls[0][0].data;
    expect(updateData.ssid).toBeNull();
    expect(updateData.notes).toBeNull();
    expect(updateData.ssid_enc).toHaveProperty('ciphertext');
    expect(updateData.notes_enc).toHaveProperty('ciphertext');
    // 6. Finding manual tetap dipertahankan (hanya isManual: false yang dihapus)
    expect(updateData.findings.deleteMany).toEqual({ isManual: false });
  });

  it('3. Create Finding menyimpan title_enc dan description_enc terenkripsi', async () => {
    const assessmentId = '11111111-1111-4111-8111-111111111111';
    mockWajibSesiAction.mockResolvedValue(userA);
    mockAssessmentFindUnique.mockResolvedValue({
      id: assessmentId,
      pemilikId: 'user-a',
    });
    mockFindingCreate.mockResolvedValue({ id: 'f-1' });
    mockAssessmentUpdate.mockResolvedValue({ id: assessmentId });

    const fd = new FormData();
    fd.set('assessmentId', assessmentId);
    fd.set('title', 'Router di lorong');
    fd.set('description', 'Mudah diakses publik');
    fd.set('severity', 'medium');

    const res = await createFindingAction(fd);
    expect(res.success).toBe(true);
    expect(mockTransaction).toHaveBeenCalledTimes(1);
    expect(mockFindingCreate).toHaveBeenCalledTimes(1);

    const findingData = mockFindingCreate.mock.calls[0][0].data;
    expect(findingData.title).toBeNull();
    expect(findingData.description).toBeNull();
    expect(findingData.title_enc).toHaveProperty('ciphertext');
    expect(findingData.description_enc).toHaveProperty('ciphertext');

    // Memastikan metadata tanda tangan diinvalidasi pada transaksi yang sama
    expect(mockAssessmentUpdate).toHaveBeenCalledTimes(1);
    expect(mockAssessmentUpdate).toHaveBeenCalledWith({
      where: { id: assessmentId },
      data: {
        signature: null,
        signatureAlgorithm: null,
        signatureKeyId: null,
        signedAt: null,
      },
    });
  });

  it('4. Pengguna tidak bisa mengubah assessment pengguna lain', async () => {
    const assessmentId = '11111111-1111-4111-8111-111111111111';
    mockWajibSesiAction.mockResolvedValue(userA);
    mockAssessmentFindUnique.mockResolvedValue({ pemilikId: 'user-b' });

    const res = await updateAssessmentAction(
      makeAssessmentFormData({ id: assessmentId }),
    );
    expect(res.success).toBe(false);
    expect(mockAssessmentUpdate).not.toHaveBeenCalled();
  });

  it('5. Pengguna tanpa session ditolak pada Create, Update, dan Finding', async () => {
    mockWajibSesiAction.mockResolvedValue(null);

    const cRes = await createAssessmentAction(makeAssessmentFormData());
    expect(cRes.success).toBe(false);

    const uRes = await updateAssessmentAction(
      makeAssessmentFormData({ id: '11111111-1111-4111-8111-111111111111' }),
    );
    expect(uRes.success).toBe(false);

    const fRes = await createFindingAction(new FormData());
    expect(fRes.success).toBe(false);
  });

  it('7. Data lama tanpa ciphertext tetap dapat ditangani oleh decryptAssessmentFields', () => {
    const legacyRecord = {
      id: '11111111-1111-4111-8111-111111111111',
      ssid: 'WiFi-Legacy',
      ssid_enc: null,
      securityProtocol: 'wpa2',
      securityProtocol_enc: null,
      passwordProtection: 'enabled',
      passwordProtection_enc: null,
      wpsEnabled: 'disabled',
      wpsEnabled_enc: null,
      firmwareStatus: 'up-to-date',
      firmwareStatus_enc: null,
      notes: 'Data lama',
      notes_enc: null,
      summary: 'Ringkasan lama',
      summary_enc: null,
      recommendations: ['Rekomendasi 1'],
      recommendations_enc: null,
    };

    const decrypted = decryptAssessmentFields(legacyRecord);
    expect(decrypted.ssid).toBe('WiFi-Legacy');
    expect(decrypted.notes).toBe('Data lama');
    expect(decrypted.recommendations).toEqual(['Rekomendasi 1']);
  });
});
