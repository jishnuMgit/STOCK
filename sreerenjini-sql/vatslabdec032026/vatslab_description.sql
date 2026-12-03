-- VAT Slab: a description for each slab (shown in the VAT Slab dropdown of the Item Group page).
-- Run the whole file once (pgAdmin Query Tool). Safe to run again.

-- 1. the new column
ALTER TABLE dbo.tblvatslab
    ADD COLUMN IF NOT EXISTS fdescription character varying(30);

-- 2. the descriptions of the slabs that are there (a description already typed is kept)
UPDATE dbo.tblvatslab
SET fdescription = CASE fvatslab
        WHEN 'NT' THEN 'Non Taxable'
        WHEN 'S'  THEN 'Standard'
        WHEN 'Z'  THEN 'Zero Rated'
    END
WHERE fvatslab IN ('NT', 'S', 'Z')
  AND COALESCE(fdescription, '') = '';

-- 3. the list function also returns the description
--    (the returned columns change, so the old function is dropped first)
DROP FUNCTION IF EXISTS dbo.fillvatslab(character varying);

CREATE FUNCTION dbo.fillvatslab(p_strcoid character varying)
    RETURNS TABLE(fvatslab character varying, fvatper numeric, fdescription character varying)
    LANGUAGE plpgsql
AS $function$
BEGIN

    RETURN QUERY
        SELECT
            t.fvatslab,
            t.fvatper,
            t.fdescription
        FROM dbo.tblvatslab t
        WHERE t.fcoid = p_strcoid
        ORDER BY t.fpositionno, t.fvatslab;

END;
$function$;

-- check
-- SELECT * FROM dbo.fillvatslab('01');
