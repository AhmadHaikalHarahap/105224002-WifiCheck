import { randomUUID } from 'node:crypto';
import { Prisma } from '@/lib/generated/prisma/client';
import { prisma } from '@/lib/prisma';
import { performAssessment } from '@/lib/assessment-rules';
import {
  decryptAssessmentFields,
  encryptAssessmentFields,
  encryptFindingFields,
} from '@/lib/assessment-crypto';
import { INVALIDATED_SIGNATURE_DATA } from '@/lib/signature';
import {
  bolehBacaAssessment,
  bolehHapusAssessment,
  bolehUbahAssessment,
  responDilarang,
  wajibSesiApi,
} from '@/lib/rbac';
import {
  assessmentEncryptedSelect,
  bacaId,
  bacaJson,
  formatDecryptedAssessment,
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
      ...assessmentEncryptedSelect,
      pemilikId: true,
    },
  });

  if (!item) return tidakAda(id);
  if (!bolehBacaAssessment(authRes.pengguna, item.pemilikId)) {
    return responDilarang('Anda tidak memiliki izin untuk melihat assessment ini.');
  }

  return Response.json(formatDecryptedAssessment(item));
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
      id: true,
      pemilikId: true,
      ssid: true,
      ssid_enc: true,
      securityProtocol: true,
      securityProtocol_enc: true,
      passwordProtection: true,
      passwordProtection_enc: true,
      wpsEnabled: true,
      wpsEnabled_enc: true,
      firmwareStatus: true,
      firmwareStatus_enc: true,
      notes: true,
      notes_enc: true,
      summary: true,
      summary_enc: true,
      recommendations: true,
      recommendations_enc: true,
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

  const terdekripsi = decryptAssessmentFields(eksisting);

  const gabungan = {
    ssid: hasil.data.ssid ?? terdekripsi.ssid,
    securityProtocol: (hasil.data.securityProtocol ??
      terdekripsi.securityProtocol) as SecurityProtocol,
    passwordProtection: (hasil.data.passwordProtection ??
      terdekripsi.passwordProtection) as ProtectionStatus,
    wpsEnabled: (hasil.data.wpsEnabled ??
      terdekripsi.wpsEnabled) as ProtectionStatus,
    firmwareStatus: (hasil.data.firmwareStatus ??
      terdekripsi.firmwareStatus) as FirmwareStatus,
    notes: hasil.data.notes ?? terdekripsi.notes,
  };

  const analisis = performAssessment(gabungan);
  const enc = encryptAssessmentFields(id, {
    ...gabungan,
    summary: analisis.summary,
    recommendations: analisis.recommendations,
  });

  try {
    const diperbarui = await prisma.assessment.update({
      where: { id },
      data: {
        ssid: null,
        securityProtocol: null,
        passwordProtection: null,
        wpsEnabled: null,
        firmwareStatus: null,
        notes: null,
        riskLevel: analisis.riskLevel,
        summary: null,
        recommendations: Prisma.DbNull,
        ...INVALIDATED_SIGNATURE_DATA,
        ssid_enc: enc.ssid_enc as unknown as Prisma.InputJsonValue,
        securityProtocol_enc: enc.securityProtocol_enc as unknown as Prisma.InputJsonValue,
        passwordProtection_enc: enc.passwordProtection_enc as unknown as Prisma.InputJsonValue,
        wpsEnabled_enc: enc.wpsEnabled_enc as unknown as Prisma.InputJsonValue,
        firmwareStatus_enc: enc.firmwareStatus_enc as unknown as Prisma.InputJsonValue,
        notes_enc: enc.notes_enc as unknown as Prisma.InputJsonValue,
        summary_enc: enc.summary_enc as unknown as Prisma.InputJsonValue,
        recommendations_enc: enc.recommendations_enc as unknown as Prisma.InputJsonValue,
        findings: {
          deleteMany: { isManual: false },
          create: analisis.findings.map((f) => {
            const findingId = randomUUID();
            const fEnc = encryptFindingFields(id, findingId, {
              title: f.title,
              description: f.description,
            });
            return {
              id: findingId,
              title: null,
              description: null,
              title_enc: fEnc.title_enc as unknown as Prisma.InputJsonValue,
              description_enc: fEnc.description_enc as unknown as Prisma.InputJsonValue,
              severity: f.severity,
              isManual: false,
            };
          }),
        },
      },
      select: assessmentEncryptedSelect,
    });

    return Response.json(formatDecryptedAssessment(diperbarui));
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
