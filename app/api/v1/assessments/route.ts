import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import type { Prisma } from '@/lib/generated/prisma/client';
import { performAssessment } from '@/lib/assessment-rules';
import {
  assessmentSelect,
  bacaJson,
  galatValidasi,
  problem,
} from '@/lib/api/problem';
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

  const [data, total] = await prisma.$transaction([
    prisma.assessment.findMany({
      where,
      select: assessmentSelect,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.assessment.count({ where }),
  ]);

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

  const item = await prisma.assessment.create({
    data: {
      pemilikId: authRes.pengguna.id,
      ssid: input.ssid,
      securityProtocol: input.securityProtocol,
      passwordProtection: input.passwordProtection,
      wpsEnabled: input.wpsEnabled,
      firmwareStatus: input.firmwareStatus,
      notes: input.notes,
      riskLevel: analisis.riskLevel,
      summary: analisis.summary,
      recommendations: analisis.recommendations as Prisma.InputJsonValue,
      findings: {
        create: analisis.findings.map((finding) => ({
          title: finding.title,
          description: finding.description,
          severity: finding.severity,
          isManual: false,
        })),
      },
    },
    select: assessmentSelect,
  });

  return Response.json(item, {
    status: 201,
    headers: { Location: `/api/v1/assessments/${item.id}` },
  });
}
