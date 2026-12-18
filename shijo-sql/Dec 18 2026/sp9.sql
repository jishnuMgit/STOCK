update dbo.tblmenu set fmenucaption ='C/S Beginning Balance' where fmenuid='110113';

update dbo.tblmenu set fmenucaption ='GL. Beginning Balance' where fmenuid='110112';


DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'dbo'
          AND table_name = 'tblageingperiod'
          AND column_name = 'fageingmode'
    ) AND NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'dbo'
          AND table_name = 'tblageingperiod'
          AND column_name = 'fageingtype'
    ) THEN
        ALTER TABLE dbo.tblageingperiod
        RENAME COLUMN fageingmode TO fageingtype;
    END IF;
END;
$$;


-- PROCEDURE: dbo.sp_getageingperiod(character varying, character varying, character varying, refcursor)

-- DROP PROCEDURE IF EXISTS dbo.sp_getageingperiod(character varying, character varying, character varying, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_getageingperiod(
	IN p_pstrcoid character varying,
	IN p_strmodule character varying,
	IN p_strageingmode character varying,
	INOUT p_result_cursor refcursor DEFAULT 'getageingperiod_cursor'::refcursor)
LANGUAGE 'plpgsql'
AS $BODY$
BEGIN
    OPEN p_result_cursor FOR
        SELECT
            fageingtype,
            ffrom,
            fto
        FROM dbo.tblageingperiod
        WHERE fcoid = p_pstrcoid
          AND fmoduleid = p_strmodule
          AND fageingtype = p_strageingmode;
END;
$BODY$;
ALTER PROCEDURE dbo.sp_getageingperiod(character varying, character varying, character varying, refcursor)
    OWNER TO postgres;
