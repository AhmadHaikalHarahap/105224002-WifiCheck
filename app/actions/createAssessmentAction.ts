
'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { assessmentSchema } from '@/lib/skema';
import { performAssessment } from '@/lib/assessment-rules';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@/lib/generated/prisma/client';
import { bolehBuatAssessment, wajibSesiAction } from '@/lib/rbac';
import {
    encryptAssessmentFields,
    encryptFindingFields,
} from '@/lib/assessment-crypto';
import {
    isSigningConfigured,
    signReport,
} from '@/lib/signature';

export interface CreateAssessmentState {
    success: boolean;
    id?: string;
    errors?: {
        ssid?: string[];
        securityProtocol?: string[];
        passwordProtection?: string[];
        wpsEnabled?: string[];
        firmwareStatus?: string[];
        notes?: string[];
        _form?: string[];
    };
}

export async function createAssessmentAction(
    formData: FormData,
): Promise<CreateAssessmentState> {
    const pengguna = await wajibSesiAction();
    if (!pengguna) {
        return {
            success: false,
            errors: { _form: ['Autentikasi diperlukan.'] },
        };
    }

    if (!bolehBuatAssessment(pengguna)) {
        return {
            success: false,
            errors: { _form: ['Role AUDITOR tidak diizinkan membuat assessment.'] },
        };
    }

    // Ambil data mentah dari form
    const rawData = {
        ssid: formData.get('ssid'),
        securityProtocol: formData.get('securityProtocol'),
        passwordProtection: formData.get('passwordProtection'),
        wpsEnabled: formData.get('wpsEnabled'),
        firmwareStatus: formData.get('firmwareStatus'),
        notes: formData.get('notes') ?? '',
    };

    // Validasi ulang di server menggunakan Zod
    const validation = assessmentSchema.safeParse(rawData);

    if (!validation.success) {
        const fieldErrors = validation.error.flatten().fieldErrors;

        return {
            success: false,
            errors: {
                ssid: fieldErrors.ssid,
                securityProtocol: fieldErrors.securityProtocol,
                passwordProtection: fieldErrors.passwordProtection,
                wpsEnabled: fieldErrors.wpsEnabled,
                firmwareStatus: fieldErrors.firmwareStatus,
                notes: fieldErrors.notes,
            },
        };
    }

    try {
        const input = validation.data;

        // Jalankan aturan penilaian keamanan WiFi
        const result = performAssessment(input);
        const assessmentId = randomUUID();
        const createdAt = new Date();
        const encryptedAssessment = encryptAssessmentFields(assessmentId, {
            ssid: input.ssid,
            securityProtocol: input.securityProtocol,
            passwordProtection: input.passwordProtection,
            wpsEnabled: input.wpsEnabled,
            firmwareStatus: input.firmwareStatus,
            notes: input.notes,
            summary: result.summary,
            recommendations: result.recommendations,
        });

        // Tanda tangan digital Ed25519 otomatis jika kunci penandatanganan tersedia di server
        const signatureData = isSigningConfigured()
            ? signReport({
                  id: assessmentId,
                  ssid: input.ssid,
                  securityProtocol: input.securityProtocol,
                  passwordProtection: input.passwordProtection,
                  wpsEnabled: input.wpsEnabled,
                  firmwareStatus: input.firmwareStatus,
                  notes: input.notes,
                  riskLevel: result.riskLevel,
                  summary: result.summary,
                  recommendations: result.recommendations,
                  findings: result.findings.map((finding) => ({
                      title: finding.title,
                      description: finding.description,
                      severity: finding.severity,
                      isManual: false,
                  })),
                  createdAt,
              })
            : null;

        // Simpan assessment dan findings sekaligus (plaintext null + ciphertext AES-256-GCM)
        const savedAssessment = await prisma.assessment.create({
            data: {
                id: assessmentId,
                pemilikId: pengguna.id,
                createdAt,
                ssid: null,
                securityProtocol: null,
                passwordProtection: null,
                wpsEnabled: null,
                firmwareStatus: null,
                notes: null,
                riskLevel: result.riskLevel,
                summary: null,
                recommendations: Prisma.DbNull,
                ssid_enc: encryptedAssessment.ssid_enc as unknown as Prisma.InputJsonValue,
                securityProtocol_enc: encryptedAssessment.securityProtocol_enc as unknown as Prisma.InputJsonValue,
                passwordProtection_enc: encryptedAssessment.passwordProtection_enc as unknown as Prisma.InputJsonValue,
                wpsEnabled_enc: encryptedAssessment.wpsEnabled_enc as unknown as Prisma.InputJsonValue,
                firmwareStatus_enc: encryptedAssessment.firmwareStatus_enc as unknown as Prisma.InputJsonValue,
                notes_enc: encryptedAssessment.notes_enc as unknown as Prisma.InputJsonValue,
                summary_enc: encryptedAssessment.summary_enc as unknown as Prisma.InputJsonValue,
                recommendations_enc: encryptedAssessment.recommendations_enc as unknown as Prisma.InputJsonValue,
                ...(signatureData
                    ? {
                          signature: signatureData.signature,
                          signatureAlgorithm: signatureData.signatureAlgorithm,
                          signatureKeyId: signatureData.signatureKeyId,
                          signedAt: new Date(signatureData.signedAt),
                      }
                    : {}),
                findings: {
                    create: result.findings.map((finding) => {
                        const findingId = randomUUID();
                        const encryptedFinding = encryptFindingFields(
                            assessmentId,
                            findingId,
                            {
                                title: finding.title,
                                description: finding.description,
                            },
                        );
                        return {
                            id: findingId,
                            title: null,
                            description: null,
                            title_enc: encryptedFinding.title_enc as unknown as Prisma.InputJsonValue,
                            description_enc: encryptedFinding.description_enc as unknown as Prisma.InputJsonValue,
                            severity: finding.severity,
                        };
                    }),
                },
            },
            select: {
                id: true,
            },
        });

        revalidatePath('/history');

        return {
            success: true,
            id: savedAssessment.id,
        };
    } catch (error) {
        console.error('Gagal menyimpan assessment:', error);

        return {
            success: false,
            errors: {
                _form: ['Terjadi kesalahan saat menyimpan assessment. Silakan coba lagi.'],
            },
        };
    }
}
