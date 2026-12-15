import { randomUUID } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@/lib/generated/prisma/client';
import { performAssessment } from '@/lib/assessment-rules';
import {
  assessmentEncryptedSelect,
  bacaJson,
  formatDecryptedAssessment,
  galatValidasi,
  problem,
} from '@/lib/api/problem';
import {
  encryptAssessmentFields,
  encryptFindingFields,
} from '@/lib/assessment-crypto';
import { skemaAssessmentBaru, skemaKueriAssessment } from '@/lib/skema';
import {
  bolehBuatAssessment,
  filterKepemilikanAssessment,
  responDilarang,
  wajibSesiApi,
} from '@/lib/rbac';

// GET /api/v1/assessments?page=1&limit=10&riskLevel=high&securityProtocol=wpa2
export async function GET(request: NextRequest) {
  const authRes = await wajibSesiApi(request);
  if (!authRes.ok) return authRes.res;

  const kueri = skemaKueriAssessment.safeParse(
    Object.fromEntries(request.nextUrl.searchParams),
  );

  if (!kueri.success) {
    return problem(400, 'Bad Request', {
      detail: 'Parameter kueri tidak valid.',
      errors: z.flattenError(kueri.error).fieldErrors,
    });
  }

  const { page, limit, riskLevel, securityProtocol } = kueri.data;
  const where: Prisma.AssessmentWhereInput = {
    ...filterKepemilikanAssessment(authRes.pengguna),
    ...(riskLevel ? { riskLevel } : {}),
    ...(securityProtocol ? { securityProtocol } : {}),
  };

  const [rows, total] = await prisma.$transaction([
    prisma.assessment.findMany({
      where,
      select: assessmentEncryptedSelect,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.assessment.count({ where }),
  ]);

  const data = rows.map((row) => formatDecryptedAssessment(row));

  return Response.json({
    data,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  });
}

// POST /api/v1/assessments
export async function POST(request: Request) {
  const authRes = await wajibSesiApi(request);
  if (!authRes.ok) return authRes.res;

  if (!bolehBuatAssessment(authRes.pengguna)) {
    return responDilarang('Role AUDITOR tidak diizinkan membuat assessment.');
  }

  const body = await bacaJson(request);
  if (!body.ok) return body.res; // 400: body bukan objek JSON valid

  const hasil = skemaAssessmentBaru.safeParse(body.data);
  if (!hasil.success) return galatValidasi(hasil.error); // 422: gagal validasi aturan domain

  const input = hasil.data;
  const analisis = performAssessment(input);
  const assessmentId = randomUUID();
  const enc = encryptAssessmentFields(assessmentId, {
    ssid: input.ssid,
    securityProtocol: input.securityProtocol,
    passwordProtection: input.passwordProtection,
    wpsEnabled: input.wpsEnabled,
    firmwareStatus: input.firmwareStatus,
    notes: input.notes,
    summary: analisis.summary,
    recommendations: analisis.recommendations,
  });

  const row = await prisma.assessment.create({
    data: {
      id: assessmentId,
      pemilikId: authRes.pengguna.id,
      ssid: null,
      securityProtocol: null,
      passwordProtection: null,
      wpsEnabled: null,
      firmwareStatus: null,
      notes: null,
      riskLevel: analisis.riskLevel,
      summary: null,
      recommendations: Prisma.DbNull,
      ssid_enc: enc.ssid_enc as unknown as Prisma.InputJsonValue,
      securityProtocol_enc: enc.securityProtocol_enc as unknown as Prisma.InputJsonValue,
      passwordProtection_enc: enc.passwordProtection_enc as unknown as Prisma.InputJsonValue,
      wpsEnabled_enc: enc.wpsEnabled_enc as unknown as Prisma.InputJsonValue,
      firmwareStatus_enc: enc.firmwareStatus_enc as unknown as Prisma.InputJsonValue,
      notes_enc: enc.notes_enc as unknown as Prisma.InputJsonValue,
      summary_enc: enc.summary_enc as unknown as Prisma.InputJsonValue,
      recommendations_enc: enc.recommendations_enc as unknown as Prisma.InputJsonValue,
      findings: {
        create: analisis.findings.map((finding) => {
          const findingId = randomUUID();
          const fEnc = encryptFindingFields(assessmentId, findingId, {
            title: finding.title,
            description: finding.description,
          });
          return {
            id: findingId,
            title: null,
            description: null,
            title_enc: fEnc.title_enc as unknown as Prisma.InputJsonValue,
            description_enc: fEnc.description_enc as unknown as Prisma.InputJsonValue,
            severity: finding.severity,
            isManual: false,
          };
        }),
      },
    },
    select: assessmentEncryptedSelect,
  });

  const item = formatDecryptedAssessment(row);

  return Response.json(item, {
    status: 201,
    headers: { Location: `/api/v1/assessments/${item.id}` },
  });
}
