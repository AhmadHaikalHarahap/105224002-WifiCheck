import { Prisma } from '@/lib/generated/prisma/client';
import { prisma } from '@/lib/prisma';
import { performAssessment } from '@/lib/assessment-rules';
import {
  bolehBacaAssessment,
  bolehHapusAssessment,
  bolehUbahAssessment,
  responDilarang,
  wajibSesiApi,
} from '@/lib/rbac';
import {
  assessmentSelect,
  bacaId,
  bacaJson,
  galatValidasi,
  problem,
} from '@/lib/api/problem';
import { skemaAssessmentUbah } from '@/lib/skema';
import type {
  FirmwareStatus,
  ProtectionStatus,
  SecurityProtocol,
} from '@/types/assessment';

type Ctx = { params: Promise<{ id: string }> };

const idTidakSah = () =>
  problem(400, 'Bad Request', {
    detail: 'Parameter id harus berupa UUID yang valid.',
  });

const tidakAda = (id: string) =>
  problem(404, 'Not Found', {
    detail: `Assessment ${id} tidak ditemukan.`,
  });

// P2025: rekaman yang akan diubah atau dihapus tidak ditemukan di basis data
const rekamanTidakAda = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025';

// GET /api/v1/assessments/{id}
export async function GET(request: Request, { params }: Ctx) {
  const authRes = await wajibSesiApi(request);
  if (!authRes.ok) return authRes.res;

  const id = await bacaId(params);
  if (id === null) return idTidakSah();

  const item = await prisma.assessment.findUnique({
    where: { id },
    select: {
      ...assessmentSelect,
      pemilikId: true,
    },
  });

  if (!item) return tidakAda(id);
  if (!bolehBacaAssessment(authRes.pengguna, item.pemilikId)) {
    return responDilarang('Anda tidak memiliki izin untuk melihat assessment ini.');
  }

  const { pemilikId: _pemilikId, ...data } = item;
  return Response.json(data);
}

// PATCH /api/v1/assessments/{id}: ubah sebagian field dan hitung ulang analisis otomatis
export async function PATCH(request: Request, { params }: Ctx) {
  const authRes = await wajibSesiApi(request);
  if (!authRes.ok) return authRes.res;

  const id = await bacaId(params);
  if (id === null) return idTidakSah();

  const eksisting = await prisma.assessment.findUnique({
    where: { id },
    select: {
      pemilikId: true,
      ssid: true,
      securityProtocol: true,
      passwordProtection: true,
      wpsEnabled: true,
      firmwareStatus: true,
      notes: true,
    },
  });

  if (!eksisting) return tidakAda(id);
  if (!bolehUbahAssessment(authRes.pengguna, eksisting.pemilikId)) {
    return responDilarang('Anda tidak memiliki izin untuk mengubah assessment ini.');
  }

  const body = await bacaJson(request);
  if (!body.ok) return body.res;

  const hasil = skemaAssessmentUbah.safeParse(body.data);
  if (!hasil.success) return galatValidasi(hasil.error);

  const gabungan = {
    ssid: hasil.data.ssid ?? eksisting.ssid,
    securityProtocol: (hasil.data.securityProtocol ??
      eksisting.securityProtocol) as SecurityProtocol,
    passwordProtection: (hasil.data.passwordProtection ??
      eksisting.passwordProtection) as ProtectionStatus,
    wpsEnabled: (hasil.data.wpsEnabled ??
      eksisting.wpsEnabled) as ProtectionStatus,
    firmwareStatus: (hasil.data.firmwareStatus ??
      eksisting.firmwareStatus) as FirmwareStatus,
    notes: hasil.data.notes ?? eksisting.notes,
  };

  const analisis = performAssessment(gabungan);

  try {
    const diperbarui = await prisma.assessment.update({
      where: { id },
      data: {
        ssid: gabungan.ssid,
        securityProtocol: gabungan.securityProtocol,
        passwordProtection: gabungan.passwordProtection,
        wpsEnabled: gabungan.wpsEnabled,
        firmwareStatus: gabungan.firmwareStatus,
        notes: gabungan.notes,
        riskLevel: analisis.riskLevel,
        summary: analisis.summary,
        recommendations: analisis.recommendations as Prisma.InputJsonValue,
        findings: {
          deleteMany: { isManual: false },
          create: analisis.findings.map((f) => ({
            title: f.title,
            description: f.description,
            severity: f.severity,
            isManual: false,
          })),
        },
      },
      select: assessmentSelect,
    });

    return Response.json(diperbarui);
  } catch (e) {
    if (rekamanTidakAda(e)) return tidakAda(id);
    throw e;
  }
}

// DELETE /api/v1/assessments/{id}
export async function DELETE(request: Request, { params }: Ctx) {
  const authRes = await wajibSesiApi(request);
  if (!authRes.ok) return authRes.res;

  const id = await bacaId(params);
  if (id === null) return idTidakSah();

  const eksisting = await prisma.assessment.findUnique({
    where: { id },
    select: {
      id: true,
      pemilikId: true,
      _count: {
        select: {
          findings: { where: { isManual: true } },
        },
      },
    },
  });

  if (!eksisting) return tidakAda(id);
  if (!bolehHapusAssessment(authRes.pengguna, eksisting.pemilikId)) {
    return responDilarang('Anda tidak memiliki izin untuk menghapus assessment ini.');
  }

  const jumlahTemuanManual = eksisting._count.findings;
  if (jumlahTemuanManual > 0) {
    return problem(409, 'Conflict', {
      detail: `Assessment ${id} masih memiliki ${jumlahTemuanManual} temuan manual. Hapus temuan manual terlebih dahulu agar data audit tidak hilang.`,
    });
  }

  try {
    await prisma.assessment.delete({ where: { id } });
  } catch (e) {
    if (rekamanTidakAda(e)) return tidakAda(id);
    throw e;
  }

  return new Response(null, { status: 204 });
}
