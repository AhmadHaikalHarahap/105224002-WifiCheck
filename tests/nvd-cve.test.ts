import { describe, expect, it } from 'vitest';
import { cariCvePerangkat } from '@/lib/integrations/nvd-cve';

describe('Integrasi NVD CVE API', () => {
  it('mengembalikan status found ketika respons eksternal berhasil dan CVE ditemukan', async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          vulnerabilities: [
            {
              cve: {
                id: 'CVE-2023-12345',
                published: '2023-05-01T00:00:00.000',
                descriptions: [
                  { lang: 'en', value: 'Router authentication bypass vulnerability.' },
                ],
                metrics: {
                  cvssMetricV31: [{ cvssData: { baseSeverity: 'HIGH' } }],
                },
              },
            },
          ],
        }),
        { status: 200 },
      );

    const hasil = await cariCvePerangkat(
      { vendor: 'TP-Link', model: 'Archer C6' },
      { fetchFn: mockFetch },
    );

    expect(hasil.status).toBe('found');
    expect(hasil.cves).toHaveLength(1);
    expect(hasil.cves[0]?.id).toBe('CVE-2023-12345');
    expect(hasil.cves[0]?.severity).toBe('HIGH');
    expect(hasil.recommendations.length).toBeGreaterThan(0);
  });

  it('mengembalikan status not_found ketika CVE tidak ditemukan', async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ vulnerabilities: [] }), { status: 200 });

    const hasil = await cariCvePerangkat(
      { vendor: 'VendorX', model: 'ModelY' },
      { fetchFn: mockFetch },
    );

    expect(hasil.status).toBe('not_found');
    expect(hasil.cves).toHaveLength(0);
    expect(hasil.message).toContain('tidak menjamin perangkat sepenuhnya aman');
  });

  it('mengembalikan status error ketika API eksternal gagal', async () => {
    const mockFetch: typeof fetch = async () =>
      new Response('Internal Server Error', { status: 500 });

    const hasil = await cariCvePerangkat(
      { vendor: 'MikroTik', model: 'hAP ac2' },
      { fetchFn: mockFetch },
    );

    expect(hasil.status).toBe('error');
    expect(hasil.cves).toHaveLength(0);
  });

  it('mengembalikan status timeout ketika permintaan melebihi batas waktu', async () => {
    const mockFetch: typeof fetch = async () => {
      const err = new Error('The operation was aborted due to timeout');
      err.name = 'TimeoutError';
      throw err;
    };

    const hasil = await cariCvePerangkat(
      { vendor: 'Asus', model: 'RT-AX55' },
      { fetchFn: mockFetch },
    );

    expect(hasil.status).toBe('timeout');
    expect(hasil.cves).toHaveLength(0);
  });

  it('mengembalikan status rate_limited ketika NVD API mengembalikan HTTP 429', async () => {
    const mockFetch: typeof fetch = async () =>
      new Response('Too Many Requests', { status: 429 });

    const hasil = await cariCvePerangkat(
      { vendor: 'D-Link', model: 'DIR-825' },
      { fetchFn: mockFetch },
    );

    expect(hasil.status).toBe('rate_limited');
    expect(hasil.cves).toHaveLength(0);
  });

  it('mengembalikan status incomplete ketika input perangkat tidak lengkap', async () => {
    const hasil = await cariCvePerangkat({ vendor: '', model: '' });

    expect(hasil.status).toBe('incomplete');
    expect(hasil.cves).toHaveLength(0);
  });
});
