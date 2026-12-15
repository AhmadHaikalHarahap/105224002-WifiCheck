import { z } from 'zod';
import type { Prisma } from '@/lib/generated/prisma/client';
import { skemaIdAssessment } from '@/lib/skema';
import {
  decryptAssessmentFields,
  type AssessmentRecordForDecryption,
} from '@/lib/assessment-crypto';

/**
 * Daftar kolom Assessment yang dikembalikan secara konsisten oleh REST API v1.
 */
export const assessmentSelect = {
  id: true,
  ssid: true,
  securityProtocol: true,
  passwordProtection: true,
  wpsEnabled: true,
  firmwareStatus: true,
  notes: true,
  riskLevel: true,
  summary: true,
  recommendations: true,
  createdAt: true,
} satisfies Prisma.AssessmentSelect;

export const assessmentEncryptedSelect = {
  ...assessmentSelect,
  ssid_enc: true,
  securityProtocol_enc: true,
  passwordProtection_enc: true,
  wpsEnabled_enc: true,
  firmwareStatus_enc: true,
  notes_enc: true,
  summary_enc: true,
  recommendations_enc: true,
} satisfies Prisma.AssessmentSelect;

export function formatDecryptedAssessment(
  row: AssessmentRecordForDecryption & { riskLevel: string; createdAt: Date },
) {
  const dec = decryptAssessmentFields(row);
  return {
    id: row.id,
    ssid: dec.ssid,
    securityProtocol: dec.securityProtocol,
    passwordProtection: dec.passwordProtection,
    wpsEnabled: dec.wpsEnabled,
    firmwareStatus: dec.firmwareStatus,
    notes: dec.notes,
    riskLevel: row.riskLevel,
    summary: dec.summary,
    recommendations: dec.recommendations,
    createdAt: row.createdAt,
  };
}

/**
 * Membentuk respons galat berformat Problem Details (RFC 9457)
 * dengan header Content-Type: application/problem+json.
 */
export function problem(
  status: number,
  title: string,
  extra: Record<string, unknown> = {},
) {
  return Response.json(
    { type: 'about:blank', title, status, ...extra },
    {
      status,
      headers: { 'Content-Type': 'application/problem+json' },
    },
  );
}

/**
 * Mengubah ZodError menjadi respons 422 Unprocessable Content
 * lengkap dengan pesan per-field dari z.flattenError().
 */
export function galatValidasi(error: z.ZodError) {
  const { formErrors, fieldErrors } = z.flattenError(error);
  return problem(422, 'Unprocessable Content', {
    detail: formErrors[0] ?? 'Data tidak lolos validasi.',
    errors: fieldErrors,
  });
}

/**
 * Membaca body JSON dengan aman. Mengembalikan respons 400 Bad Request
 * berformat Problem Details apabila body bukan JSON yang valid (atau bukan objek JSON).
 */
export async function bacaJson(request: Request) {
  try {
    const parsed: unknown = await request.json();
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      const res = problem(400, 'Bad Request', {
        detail: 'Body permintaan harus berupa objek JSON yang valid.',
      });
      return { ok: false as const, res };
    }
    return { ok: true as const, data: parsed };
  } catch {
    const res = problem(400, 'Bad Request', {
      detail: 'Body harus JSON yang valid.',
    });
    return { ok: false as const, res };
  }
}

/**
 * Mengekstrak dan memvalidasi parameter path `id` (Promise di Next.js 16)
 * terhadap format UUID sebelum dipakai pada kueri Prisma.
 */
export async function bacaId(params: Promise<{ id: string }>) {
  const { id } = await params;
  const hasil = skemaIdAssessment.safeParse(id);
  return hasil.success ? hasil.data : null;
}
