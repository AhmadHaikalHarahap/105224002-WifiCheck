import { headers } from 'next/headers';
import { ambilSesi, auth } from '@/lib/auth';
import { problem } from '@/lib/api/problem';

export type RolePengguna = 'USER' | 'ADMIN' | 'AUDITOR';

export interface PenggunaSesi {
  id: string;
  email: string;
  name: string;
  role: RolePengguna;
}

export function normalisasiRole(role?: string | null): RolePengguna {
  if (role === 'ADMIN' || role === 'AUDITOR') {
    return role;
  }
  return 'USER';
}

export function bolehBacaAssessment(
  pengguna: PenggunaSesi,
  pemilikId: string | null,
): boolean {
  if (pengguna.role === 'ADMIN' || pengguna.role === 'AUDITOR') {
    return true;
  }
  return pemilikId !== null && pemilikId === pengguna.id;
}

export function bolehBuatAssessment(pengguna: PenggunaSesi): boolean {
  return pengguna.role === 'USER' || pengguna.role === 'ADMIN';
}

export function bolehUbahAssessment(
  pengguna: PenggunaSesi,
  pemilikId: string | null,
): boolean {
  if (pengguna.role === 'ADMIN') {
    return true;
  }
  if (pengguna.role === 'AUDITOR') {
    return false;
  }
  return pemilikId !== null && pemilikId === pengguna.id;
}

export function bolehHapusAssessment(
  pengguna: PenggunaSesi,
  pemilikId: string | null,
): boolean {
  return bolehUbahAssessment(pengguna, pemilikId);
}

export function bolehKelolaFinding(
  pengguna: PenggunaSesi,
  pemilikId: string | null,
): boolean {
  return bolehUbahAssessment(pengguna, pemilikId);
}

export function bolehUbahRole(pengguna: PenggunaSesi): boolean {
  return pengguna.role === 'ADMIN';
}

export function bolehTandaTanganLaporan(
  pengguna: PenggunaSesi,
  pemilikId: string | null,
): boolean {
  return bolehUbahAssessment(pengguna, pemilikId);
}

export function filterKepemilikanAssessment(pengguna: PenggunaSesi): {
  pemilikId?: string;
} {
  if (pengguna.role === 'ADMIN' || pengguna.role === 'AUDITOR') {
    return {};
  }
  return { pemilikId: pengguna.id };
}

export async function wajibSesiApi(
  request: Request,
): Promise<
  { ok: true; pengguna: PenggunaSesi } | { ok: false; res: Response }
> {
  const sesi = await ambilSesi(request);
  if (!sesi?.user) {
    return {
      ok: false,
      res: problem(401, 'Unauthorized', {
        detail: 'Autentikasi diperlukan.',
      }),
    };
  }

  return {
    ok: true,
    pengguna: {
      id: sesi.user.id,
      email: sesi.user.email,
      name: sesi.user.name,
      role: normalisasiRole(sesi.user.role),
    },
  };
}

export async function wajibSesiAction(): Promise<PenggunaSesi | null> {
  const sesi = await auth.api.getSession({
    headers: await headers(),
  });

  if (!sesi?.user) {
    return null;
  }

  return {
    id: sesi.user.id,
    email: sesi.user.email,
    name: sesi.user.name,
    role: normalisasiRole(sesi.user.role),
  };
}

export function responDilarang(detail = 'Anda tidak memiliki izin untuk mengakses resource ini.') {
  return problem(403, 'Forbidden', { detail });
}
