'use server';

import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { bolehUbahRole, wajibSesiAction } from '@/lib/rbac';

const updateRoleSchema = z.object({
  userId: z.string().trim().min(1, 'ID pengguna wajib diisi.'),
  role: z.enum(['USER', 'ADMIN', 'AUDITOR'], {
    error: 'Role tidak valid. Pilihan yang tersedia: USER, ADMIN, AUDITOR.',
  }),
});

/**
 * Mengubah role pengguna. Hanya dapat dijalankan oleh ADMIN yang terautentikasi.
 */
export async function updateUserRoleAction(input: {
  userId: string;
  role: 'USER' | 'ADMIN' | 'AUDITOR';
}) {
  const pengguna = await wajibSesiAction();

  if (!pengguna) {
    return {
      success: false,
      message: 'Autentikasi diperlukan.',
    };
  }

  if (!bolehUbahRole(pengguna)) {
    return {
      success: false,
      message: 'Akses ditolak. Hanya ADMIN yang dapat mengubah role pengguna.',
    };
  }

  const parsed = updateRoleSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? 'Input tidak valid.',
    };
  }

  const targetUser = await prisma.user.findUnique({
    where: { id: parsed.data.userId },
    select: { id: true },
  });

  if (!targetUser) {
    return {
      success: false,
      message: 'Pengguna tidak ditemukan.',
    };
  }

  const updated = await prisma.user.update({
    where: { id: parsed.data.userId },
    data: { role: parsed.data.role },
    select: { id: true, email: true, role: true },
  });

  return {
    success: true,
    data: updated,
  };
}
