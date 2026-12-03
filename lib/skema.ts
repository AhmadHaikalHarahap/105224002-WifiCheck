import { z } from 'zod';

// Daftar konstanta nilai enum bersama untuk formulir Modul 5/6 dan REST API Modul 8
export const SECURITY_PROTOCOLS = [
  'open',
  'wep',
  'wpa2',
  'wpa3',
  'unknown',
] as const;

export const PASSWORD_PROTECTIONS = ['enabled', 'disabled', 'unknown'] as const;
export const WPS_STATUSES = ['enabled', 'disabled', 'unknown'] as const;
export const FIRMWARE_STATUSES = ['up-to-date', 'outdated', 'unknown'] as const;
export const RISK_LEVELS = ['low', 'medium', 'high'] as const;

// Helper untuk menghitung panjang byte UTF-8 sesuai standar IEEE 802.11 SSID (maks. 32 byte)
function utf8ByteLength(str: string): number {
  return new TextEncoder().encode(str).length;
}

// Skema dasar bidang Assessment: dipakai bersama oleh Server Actions (Modul 5/6) dan Route Handlers (Modul 8)
export const skemaAssessmentDasar = z.object({
  ssid: z
    .string({ error: 'Nama jaringan (SSID) wajib diisi.' })
    .trim()
    .min(1, 'Nama jaringan (SSID) wajib diisi.')
    .max(32, 'Nama jaringan maksimal 32 karakter.')
    .refine(
      (val) => utf8ByteLength(val) <= 32,
      'Nama jaringan tidak boleh melebihi 32 byte UTF-8.',
    ),
  securityProtocol: z.enum(SECURITY_PROTOCOLS, {
    error: 'Protokol keamanan yang dipilih tidak valid.',
  }),
  passwordProtection: z.enum(PASSWORD_PROTECTIONS, {
    error: 'Status perlindungan password tidak valid.',
  }),
  wpsEnabled: z.enum(WPS_STATUSES, {
    error: 'Status WPS tidak valid.',
  }),
  firmwareStatus: z.enum(FIRMWARE_STATUSES, {
    error: 'Status firmware tidak valid.',
  }),
  notes: z
    .string({ error: 'Catatan harus berupa teks.' })
    .trim()
    .max(250, 'Catatan tidak boleh melebihi 250 karakter.'),
});

// Kompatibilitas Server Actions Modul 5 & Modul 6 (notes opsional dengan nilai bawaan string kosong)
export const assessmentSchema = skemaAssessmentDasar.extend({
  notes: z
    .string({ error: 'Catatan harus berupa teks.' })
    .trim()
    .max(250, 'Catatan tidak boleh melebihi 250 karakter.')
    .optional()
    .default(''),
});

// POST /api/v1/assessments: body JSON bertipe, notes opsional (default "")
export const skemaAssessmentBaru = assessmentSchema;

// PATCH /api/v1/assessments/{id}: semua field opsional, tetapi minimal satu field wajib dikirim
export const skemaAssessmentUbah = skemaAssessmentDasar
  .partial()
  .refine((obj) => Object.keys(obj).length > 0, {
    error: 'Kirim minimal satu field yang diubah.',
  });

// GET /api/v1/assessments: validasi dan koersi parameter kueri (paginasi + filter)
export const skemaKueriAssessment = z.object({
  page: z.coerce
    .number({ error: 'Parameter page harus berupa angka.' })
    .int('Parameter page harus bilangan bulat.')
    .min(1, 'Parameter page minimal 1.')
    .default(1),
  limit: z.coerce
    .number({ error: 'Parameter limit harus berupa angka.' })
    .int('Parameter limit harus bilangan bulat.')
    .min(1, 'Parameter limit minimal 1.')
    .max(50, 'Parameter limit maksimal 50.')
    .default(10),
  riskLevel: z
    .enum(RISK_LEVELS, {
      error: 'Filter riskLevel harus bernilai low, medium, atau high.',
    })
    .optional(),
  securityProtocol: z
    .enum(SECURITY_PROTOCOLS, {
      error: 'Filter securityProtocol tidak valid.',
    })
    .optional(),
});

// Parameter path {id}: wajib berupa UUID yang sah sesuai kolom @db.Uuid di PostgreSQL
export const skemaIdAssessment = z.uuid({
  error: 'Parameter id harus berupa UUID yang valid.',
});

export type AssessmentFormData = z.infer<typeof assessmentSchema>;
export type AssessmentUpdateData = z.infer<typeof skemaAssessmentUbah>;
export type AssessmentQueryData = z.infer<typeof skemaKueriAssessment>;
