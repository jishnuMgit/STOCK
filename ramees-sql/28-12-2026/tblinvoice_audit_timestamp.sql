-- C User / M User time on Invoice and Credit Note showed 00:00.
-- Cause: dbo.tblinvoice.fcuserdate / fmuserdate are type "date", so the time written by
-- the save procedures (CURRENT_TIMESTAMP) was cut off.
-- Run the whole file in pgAdmin. Safe to run again.
-- Rows saved before this keep 00:00: their time was never stored.
-- Do not run 26-12-2026/tblinvoice_boss_structure.sql after this: it turns the columns back into "date".

ALTER TABLE dbo.tblinvoice
    ALTER COLUMN fcuserdate TYPE timestamp without time zone USING fcuserdate::timestamp,
    ALTER COLUMN fmuserdate TYPE timestamp without time zone USING fmuserdate::timestamp;

-- check: both must say "timestamp without time zone"
SELECT column_name, data_type
  FROM information_schema.columns
 WHERE table_schema = 'dbo' AND table_name = 'tblinvoice'
   AND column_name IN ('fcuserdate', 'fmuserdate');
