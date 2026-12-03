import { prisma } from '@/lib/prisma';
import { bacaId, problem } from '@/lib/api/problem';

type Ctx = { params: Promise<{ id: string }> };

// GET /api/v1/assessments/{id}/findings: resource bersarang dari relasi Modul 6
export async function GET(_request: Request, { params }: Ctx) {
  const id = await bacaId(params);
  if (id === null) {
    return problem(400, 'Bad Request', {
      detail: 'Parameter id harus berupa UUID yang valid.',
    });
  }

  const assessment = await prisma.assessment.findUnique({
    where: { id },
    select: {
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

  return Response.json({ data: assessment.findings });
}
