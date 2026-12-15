import type { NextRequest } from 'next/server';
import { wajibSesiApi } from '@/lib/rbac';
import { cariCvePerangkat } from '@/lib/integrations/nvd-cve';

export async function GET(request: NextRequest) {
  const authRes = await wajibSesiApi(request);
  if (!authRes.ok) return authRes.res;

  const params = request.nextUrl.searchParams;
  const vendor = params.get('vendor') ?? '';
  const model = params.get('model') ?? '';
  const firmwareVersion = params.get('firmwareVersion') ?? '';

  const result = await cariCvePerangkat({ vendor, model, firmwareVersion });
  return Response.json(result);
}
