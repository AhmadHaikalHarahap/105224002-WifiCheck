export interface NvdCveItem {
  id: string;
  description: string;
  severity: string;
  published: string;
}

export type NvdLookupStatus =
  | 'found'
  | 'not_found'
  | 'incomplete'
  | 'rate_limited'
  | 'timeout'
  | 'error';

export interface NvdLookupResult {
  status: NvdLookupStatus;
  query: string;
  cves: NvdCveItem[];
  message: string;
  recommendations: string[];
}

export interface DeviceQueryInput {
  vendor?: string;
  model?: string;
  firmwareVersion?: string;
}

const NVD_API_URL = 'https://services.nvd.nist.gov/rest/json/cves/2.0';
const DEFAULT_TIMEOUT_MS = 8000;

export async function cariCvePerangkat(
  input: DeviceQueryInput,
  options?: { timeoutMs?: number; fetchFn?: typeof fetch },
): Promise<NvdLookupResult> {
  const vendor = input.vendor?.trim() ?? '';
  const model = input.model?.trim() ?? '';
  const firmwareVersion = input.firmwareVersion?.trim() ?? '';

  if (!vendor && !model) {
    return {
      status: 'incomplete',
      query: '',
      cves: [],
      message:
        'Data perangkat belum lengkap. Masukkan minimal vendor atau model router untuk mencari CVE di NVD.',
      recommendations: [],
    };
  }

  const query = [vendor, model, firmwareVersion].filter(Boolean).join(' ');
  const url = `${NVD_API_URL}?keywordSearch=${encodeURIComponent(query)}&resultsPerPage=5`;
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (process.env.NVD_API_KEY) {
    headers.apiKey = process.env.NVD_API_KEY;
  }

  const fetchImpl = options?.fetchFn ?? fetch;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (response.status === 429 || response.status === 403) {
      return {
        status: 'rate_limited',
        query,
        cves: [],
        message:
          'Batas permintaan NVD API tercapai (rate limit). Coba lagi beberapa saat atau konfigurasikan NVD_API_KEY.',
        recommendations: [],
      };
    }

    if (!response.ok) {
      return {
        status: 'error',
        query,
        cves: [],
        message: `Gagal menghubungi NVD API (HTTP ${response.status}). Pemeriksaan WiFi utama tetap valid.`,
        recommendations: [],
      };
    }

    const data = (await response.json()) as {
      vulnerabilities?: Array<{
        cve?: {
          id?: string;
          published?: string;
          descriptions?: Array<{ lang?: string; value?: string }>;
          metrics?: {
            cvssMetricV31?: Array<{ cvssData?: { baseSeverity?: string } }>;
            cvssMetricV2?: Array<{ baseSeverity?: string }>;
          };
        };
      }>;
    };

    const vulnerabilities = data.vulnerabilities ?? [];
    if (vulnerabilities.length === 0) {
      return {
        status: 'not_found',
        query,
        cves: [],
        message:
          'Tidak ditemukan CVE yang cocok di NVD untuk kata kunci tersebut. Catatan: tidak ditemukannya CVE tidak menjamin perangkat sepenuhnya aman.',
        recommendations: [
          'Tetap periksa pembaruan firmware resmi dari vendor secara berkala.',
        ],
      };
    }

    const cves: NvdCveItem[] = vulnerabilities
      .map((item) => {
        const cve = item.cve;
        if (!cve?.id) return null;
        const descEn =
          cve.descriptions?.find((d) => d.lang === 'en')?.value ??
          cve.descriptions?.[0]?.value ??
          'Deskripsi tidak tersedia.';
        const severity =
          cve.metrics?.cvssMetricV31?.[0]?.cvssData?.baseSeverity ??
          cve.metrics?.cvssMetricV2?.[0]?.baseSeverity ??
          'UNKNOWN';

        return {
          id: cve.id,
          description: descEn,
          severity,
          published: cve.published ?? '',
        };
      })
      .filter((item): item is NvdCveItem => item !== null);

    return {
      status: 'found',
      query,
      cves,
      message: `Ditemukan ${cves.length} CVE terkait dari NVD untuk "${query}".`,
      recommendations: [
        `Periksa patch atau pembaruan firmware untuk mengatasi ${cves.map((c) => c.id).join(', ')}.`,
      ],
    };
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === 'TimeoutError' || err.name === 'AbortError');

    if (isTimeout) {
      return {
        status: 'timeout',
        query,
        cves: [],
        message:
          'Permintaan ke NVD API melebihi batas waktu (timeout). Pemeriksaan WiFi utama tetap berfungsi normal.',
        recommendations: [],
      };
    }

    return {
      status: 'error',
      query,
      cves: [],
      message:
        'Terjadi kesalahan saat menghubungi layanan NVD API. Pemeriksaan WiFi utama tetap berfungsi normal.',
      recommendations: [],
    };
  }
}
