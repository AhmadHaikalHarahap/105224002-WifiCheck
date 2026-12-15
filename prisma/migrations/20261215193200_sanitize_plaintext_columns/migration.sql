BEGIN;

UPDATE "Assessment"
SET
  "ssid" = NULL,
  "securityProtocol" = NULL,
  "passwordProtection" = NULL,
  "wpsEnabled" = NULL,
  "firmwareStatus" = NULL,
  "notes" = NULL,
  "summary" = NULL,
  "recommendations" = NULL
WHERE "ssid_enc" IS NOT NULL
  AND "securityProtocol_enc" IS NOT NULL
  AND "passwordProtection_enc" IS NOT NULL
  AND "wpsEnabled_enc" IS NOT NULL
  AND "firmwareStatus_enc" IS NOT NULL
  AND "notes_enc" IS NOT NULL
  AND "summary_enc" IS NOT NULL
  AND "recommendations_enc" IS NOT NULL;

UPDATE "Finding"
SET
  "title" = NULL,
  "description" = NULL
WHERE "title_enc" IS NOT NULL
  AND "description_enc" IS NOT NULL;

COMMIT;
