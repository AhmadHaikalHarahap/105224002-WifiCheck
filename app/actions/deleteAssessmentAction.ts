
'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { bolehHapusAssessment, wajibSesiAction } from '@/lib/rbac';

export async function deleteAssessmentAction(formData: FormData): Promise<void> {
    const pengguna = await wajibSesiAction();
    if (!pengguna) {
        return;
    }

    const id = formData.get('id');

    if (typeof id !== 'string' || !id) {
        console.error('ID assessment tidak valid.');
        return;
    }

    try {
        const eksisting = await prisma.assessment.findUnique({
            where: { id },
            select: { pemilikId: true },
        });

        if (!eksisting || !bolehHapusAssessment(pengguna, eksisting.pemilikId)) {
            return;
        }

        await prisma.assessment.delete({
            where: {
                id,
            },
        });

        revalidatePath('/history');
        revalidatePath(`/reports/${id}`);
    } catch (error) {
        console.error('Gagal menghapus assessment:', error);
    }
}
