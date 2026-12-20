'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import {
  bolehBacaAssessment,
  bolehTandaTanganLaporan,
  wajibSesiAction,
} from '@/lib/rbac';
import {
  decryptAssessmentFields,
  decryptFindingFields,
} from '@/lib/assessment-crypto';
import {
  computeReportDigest,
  isSigningConfigured,
  signReport,
  verifyReportSignature,
  type SignatureVerificationResult,
} from '@/lib/signature';

const uuidSchema = z.string().uuid('ID assessment tidak valid.');

export interface SignReportActionResult {
  success: boolean;
  message: string;
  verification?: SignatureVerificationResult;
}

export interface VerifyReportActionResult {
  success: boolean;
  message?: string;
  verification?: SignatureVerificationResult;
}

function buildSignableReport(record: {
  id: string;
  riskLevel: string;
  createdAt: Date;
  ssid: string | null;
  ssid_enc: unknown;
  securityProtocol: string | null;
  securityProtocol_enc: unknown;
  passwordProtection: string | null;
  passwordProtection_enc: unknown;
  wpsEnabled: string | null;
  wpsEnabled_enc: unknown;
  firmwareStatus: string | null;
  firmwareStatus_enc: unknown;
  notes: string | null;
  notes_enc: unknown;
  summary: string | null;
  summary_enc: unknown;
  recommendations: unknown;
  recommendations_enc: unknown;
  findings: Array<{
    id: string;
    title: string | null;
    title_enc: unknown;
    description: string | null;
    description_enc: unknown;
    severity: string;
    isManual: boolean;
  }>;
}) {
  const dec = decryptAssessmentFields(record);
  const findings = record.findings.map((finding) => {
    const decF = decryptFindingFields({
      ...finding,
      assessmentId: record.id,
    });
    return {
      title: decF.title,
      description: decF.description,
      severity: finding.severity,
      isManual: finding.isManual,
    };
  });

  return {
    id: record.id,
    ssid: dec.ssid,
    securityProtocol: dec.securityProtocol,
    passwordProtection: dec.passwordProtection,
    wpsEnabled: dec.wpsEnabled,
    firmwareStatus: dec.firmwareStatus,
    notes: dec.notes,
    riskLevel: record.riskLevel,
    summary: dec.summary,
    recommendations: dec.recommendations,
    findings,
    createdAt: record.createdAt.toISOString(),
  };
}

/**
 * Menandatangani laporan pemeriksaan WiFi menggunakan Ed25519 (server-side).
 * Hanya pemilik assessment atau ADMIN yang diizinkan (sesuai RBAC).
 */
export async function signReportAction(
  assessmentId: string,
): Promise<SignReportActionResult> {
  const pengguna = await wajibSesiAction();
  if (!pengguna) {
    return {
      success: false,
      message: 'Autentikasi diperlukan.',
    };
  }

  const idValidation = uuidSchema.safeParse(assessmentId);
  if (!idValidation.success) {
    return {
      success: false,
      message: 'ID assessment tidak valid.',
    };
  }

  if (!isSigningConfigured()) {
    return {
      success: false,
      message:
        'Penandatanganan digital belum dikonfigurasi pada server.',
    };
  }

  try {
    const txResult = await prisma.$transaction(async (tx) => {
      // 1. Kunci baris Assessment secara eksklusif (FOR UPDATE) agar mutasi
      //    Assessment/Finding yang bersamaan tidak dapat menyelip saat signing.
      const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "Assessment"
        WHERE "id" = ${idValidation.data}::uuid
        FOR UPDATE
      `;

      if (lockedRows.length === 0) {
        return {
          success: false as const,
          message: 'Assessment tidak ditemukan.',
        };
      }

      // 2. Baca state laporan aktual di dalam transaksi terkunci
      const record = await tx.assessment.findUnique({
        where: { id: idValidation.data },
        include: {
          findings: {
            orderBy: [{ isManual: 'asc' }, { id: 'asc' }],
          },
        },
      });

      if (!record) {
        return {
          success: false as const,
          message: 'Assessment tidak ditemukan.',
        };
      }

      if (!bolehTandaTanganLaporan(pengguna, record.pemilikId)) {
        return {
          success: false as const,
          message: 'Anda tidak memiliki izin untuk menandatangani laporan ini.',
        };
      }

      // 3. Canonicalisasi, hitung digest, dan tandatangani laporan
      const reportPayload = buildSignableReport(record);
      const digestBeforeSign = computeReportDigest(reportPayload);
      const metadata = signReport(reportPayload);

      // 4. Verifikasi ulang state laporan sebelum menulis signature (defense-in-depth)
      const latestRecord = await tx.assessment.findUnique({
        where: { id: record.id },
        include: {
          findings: {
            orderBy: [{ isManual: 'asc' }, { id: 'asc' }],
          },
        },
      });

      if (!latestRecord) {
        return {
          success: false as const,
          message: 'Assessment tidak ditemukan saat menyimpan tanda tangan.',
        };
      }

      const latestDigest = computeReportDigest(buildSignableReport(latestRecord));
      if (latestDigest !== digestBeforeSign) {
        return {
          success: false as const,
          message:
            'Laporan berubah saat proses penandatanganan. Silakan muat ulang dan coba lagi.',
        };
      }

      // 5. Simpan metadata tanda tangan pada baris yang sama dalam transaksi terkunci
      await tx.assessment.update({
        where: { id: record.id },
        data: {
          signature: metadata.signature,
          signatureAlgorithm: metadata.signatureAlgorithm,
          signatureKeyId: metadata.signatureKeyId,
          signedAt: new Date(metadata.signedAt),
        },
      });

      const verification = verifyReportSignature(reportPayload, metadata);

      return {
        success: true as const,
        assessmentId: record.id,
        message: 'Laporan berhasil ditandatangani dengan Ed25519.',
        verification,
      };
    });

    if (!txResult.success) {
      return txResult;
    }

    revalidatePath(`/reports/${txResult.assessmentId}`);

    return {
      success: true,
      message: txResult.message,
      verification: txResult.verification,
    };
  } catch {
    return {
      success: false,
      message: 'Gagal menandatangani laporan. Silakan coba lagi.',
    };
  }
}

/**
 * Memverifikasi ulang tanda tangan digital laporan dari sisi server.
 */
export async function verifyReportAction(
  assessmentId: string,
): Promise<VerifyReportActionResult> {
  const pengguna = await wajibSesiAction();
  if (!pengguna) {
    return {
      success: false,
      message: 'Autentikasi diperlukan.',
    };
  }

  const idValidation = uuidSchema.safeParse(assessmentId);
  if (!idValidation.success) {
    return {
      success: false,
      message: 'ID assessment tidak valid.',
    };
  }

  try {
    const record = await prisma.assessment.findUnique({
      where: { id: idValidation.data },
      include: {
        findings: {
          orderBy: [{ isManual: 'asc' }, { id: 'asc' }],
        },
      },
    });

    if (!record) {
      return {
        success: false,
        message: 'Assessment tidak ditemukan.',
      };
    }

    if (!bolehBacaAssessment(pengguna, record.pemilikId)) {
      return {
        success: false,
        message: 'Anda tidak memiliki izin untuk memverifikasi laporan ini.',
      };
    }

    const reportPayload = buildSignableReport(record);
    const verification = verifyReportSignature(reportPayload, {
      signature: record.signature,
      signatureAlgorithm: record.signatureAlgorithm,
      signatureKeyId: record.signatureKeyId,
      signedAt: record.signedAt,
    });

    return {
      success: true,
      verification,
    };
  } catch {
    return {
      success: false,
      message: 'Gagal memverifikasi tanda tangan laporan.',
    };
  }
}
