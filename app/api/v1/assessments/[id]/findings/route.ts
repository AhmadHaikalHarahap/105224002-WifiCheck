import { prisma } from '@/lib/prisma';
import { bacaId, problem } from '@/lib/api/problem';
import { bolehBacaAssessment, responDilarang, wajibSesiApi } from '@/lib/rbac';

type Ctx = { params: Promise<{ id: string }> };

// GET /api/v1/assessments/{id}/findings: resource bersarang dari relasi Modul 6
export async function GET(request: Request, { params }: Ctx) {
  const authRes = await wajibSesiApi(request);
  if (!authRes.ok) return authRes.res;

  const id = await bacaId(params);
  if (id === null) {
    return problem(400, 'Bad Request', {
      detail: 'Parameter id harus berupa UUID yang valid.',
    });
  }

  const assessment = await prisma.assessment.findUnique({
    where: { id },
    select: {
      pemilikId: true,
      findings: {
        select: {
          id: true,
          assessmentId: true,
          title: true,
          description: true,
          severity: true,
          isManual: true,
        },
        orderBy: [{ isManual: 'desc' }, { id: 'asc' }],
      },
    },
  });

  if (!assessment) {
    return problem(404, 'Not Found', {
      detail: `Assessment ${id} tidak ditemukan.`,
    });
  }

  if (!bolehBacaAssessment(authRes.pengguna, assessment.pemilikId)) {
    return responDilarang('Anda tidak memiliki izin untuk melihat temuan assessment ini.');
  }

  return Response.json({ data: assessment.findings });
}
