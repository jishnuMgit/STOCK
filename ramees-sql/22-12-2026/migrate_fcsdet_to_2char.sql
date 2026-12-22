-- fcsdet: 3-char (100/010/110) -> 2-char (10/01/11).
-- 1) inspect what exists (expect only 100/010/110, plus any already-converted 10/01/11)
SELECT fcsdet, length(fcsdet) AS len, count(*) FROM dbo.tblaccountcs GROUP BY fcsdet ORDER BY 1;

-- 2) column definition: must allow >= 2 chars (a varchar(3)/char(3) is fine; char(3) would pad to '10 ')
SELECT data_type, character_maximum_length FROM information_schema.columns
WHERE table_schema='dbo' AND table_name='tblaccountcs' AND column_name='fcsdet';
-- if it is character(3), run first:
-- ALTER TABLE dbo.tblaccountcs ALTER COLUMN fcsdet TYPE varchar(3);  -- or varchar(2) after the update

-- 3) safe migration: only the three known old values; anything else is left untouched
BEGIN;
UPDATE dbo.tblaccountcs SET fcsdet = CASE fcsdet WHEN '100' THEN '10' WHEN '010' THEN '01' WHEN '110' THEN '11' END
WHERE fcsdet IN ('100','010','110');

-- 4) verify: should list only 10/01/11 (and any pre-existing unexpected values, which were not touched)
SELECT fcsdet, length(fcsdet) AS len, count(*) FROM dbo.tblaccountcs GROUP BY fcsdet ORDER BY 1;
COMMIT;
