
'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { assessmentSchema } from '@/lib/skema';
import { performAssessment } from '@/lib/assessment-rules';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@/lib/generated/prisma/client';
import { bolehUbahAssessment, wajibSesiAction } from '@/lib/rbac';
import {
    encryptAssessmentFields,
    encryptFindingFields,
} from '@/lib/assessment-crypto';
import { INVALIDATED_SIGNATURE_DATA } from '@/lib/signature';

export async function updateAssessmentAction(formData: FormData) {
    const pengguna = await wajibSesiAction();
    if (!pengguna) {
        return {
            success: false,
            message: 'Autentikasi diperlukan.',
        };
    }

    const id = formData.get('id');

    // Validasi ID assessment
    if (typeof id !== 'string' || !id) {
        return {
            success: false,
            message: 'ID assessment tidak valid.',
        };
    }

    // Mengambil data dari form
    const rawData = {
        ssid: formData.get('ssid'),
        securityProtocol: formData.get('securityProtocol'),
        passwordProtection: formData.get('passwordProtection'),
        wpsEnabled: formData.get('wpsEnabled'),
        firmwareStatus: formData.get('firmwareStatus'),
        notes: formData.get('notes') ?? '',
    };

    // Validasi menggunakan Zod
    const validation = assessmentSchema.safeParse(rawData);

    if (!validation.success) {
        return {
            success: false,
            message: 'Data tidak valid. Periksa kembali isian form.',
            errors: validation.error.flatten().fieldErrors,
        };
    }

    try {
        const eksisting = await prisma.assessment.findUnique({
            where: { id },
            select: { pemilikId: true },
        });

        if (!eksisting) {
            return {
                success: false,
                message: 'Assessment tidak ditemukan.',
            };
        }

        if (!bolehUbahAssessment(pengguna, eksisting.pemilikId)) {
            return {
                success: false,
                message: 'Anda tidak memiliki izin untuk mengubah assessment ini.',
            };
        }

        const input = validation.data;

        // Menjalankan ulang analisis keamanan
        const result = performAssessment(input);
        const encryptedAssessment = encryptAssessmentFields(id, {
            ssid: input.ssid,
            securityProtocol: input.securityProtocol,
            passwordProtection: input.passwordProtection,
            wpsEnabled: input.wpsEnabled,
            firmwareStatus: input.firmwareStatus,
            notes: input.notes,
            summary: result.summary,
            recommendations: result.recommendations,
        });

        // Memperbarui assessment di database (plaintext null + ciphertext AES-256-GCM)
        await prisma.assessment.update({
            where: { id },
            data: {
                ssid: null,
                securityProtocol: null,
                passwordProtection: null,
                wpsEnabled: null,
                firmwareStatus: null,
                notes: null,

                riskLevel: result.riskLevel,
                summary: null,

                recommendations: Prisma.DbNull,
                ...INVALIDATED_SIGNATURE_DATA,
                ssid_enc: encryptedAssessment.ssid_enc as unknown as Prisma.InputJsonValue,
                securityProtocol_enc: encryptedAssessment.securityProtocol_enc as unknown as Prisma.InputJsonValue,
                passwordProtection_enc: encryptedAssessment.passwordProtection_enc as unknown as Prisma.InputJsonValue,
                wpsEnabled_enc: encryptedAssessment.wpsEnabled_enc as unknown as Prisma.InputJsonValue,
                firmwareStatus_enc: encryptedAssessment.firmwareStatus_enc as unknown as Prisma.InputJsonValue,
                notes_enc: encryptedAssessment.notes_enc as unknown as Prisma.InputJsonValue,
                summary_enc: encryptedAssessment.summary_enc as unknown as Prisma.InputJsonValue,
                recommendations_enc: encryptedAssessment.recommendations_enc as unknown as Prisma.InputJsonValue,

                // Memperbarui temuan otomatis saja
                // Temuan manual tidak ikut dihapus
                findings: {
                    deleteMany: {
                        isManual: false,
                    },

                    create: result.findings.map((finding) => {
                        const findingId = randomUUID();
                        const encryptedFinding = encryptFindingFields(
                            id,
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
                            isManual: false,
                        };
                    }),
                },
            },
        });

        // Memperbarui cache halaman
        revalidatePath('/history');
        revalidatePath(`/reports/${id}`);
        revalidatePath(`/reports/${id}/edit`);

        return {
            success: true,
            message: 'Assessment berhasil diperbarui.',
            id,
        };
    } catch (error) {
        console.error('Gagal memperbarui assessment:', error);

        return {
            success: false,
            message: 'Gagal memperbarui assessment. Silakan coba lagi.',
        };
    }
}
