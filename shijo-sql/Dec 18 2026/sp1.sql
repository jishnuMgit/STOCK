 DROP PROCEDURE IF EXISTS dbo.sp_pagebeginningstock(character varying, character varying, character varying, character varying, character varying, character varying, timestamp without time zone, boolean, character varying, smallint, character varying, character varying, numeric, numeric, numeric, smallint, character varying, character varying, character varying, character varying, timestamp without time zone, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_pagebeginningstock(
	IN p_strmode character varying,
	IN p_pstrcoid character varying,
	IN p_pstryear character varying,
	IN p_strbrid character varying,
	IN p_strdoctype character varying,
	IN p_strdocno character varying DEFAULT NULL::character varying,
	IN p_dtpdate timestamp without time zone DEFAULT NULL::timestamp without time zone,
	IN p_blnpost boolean DEFAULT false,
	IN p_strtransno character varying DEFAULT NULL::character varying,
	IN p_intslno smallint DEFAULT 0,
	IN p_stritemid character varying DEFAULT NULL::character varying,
	IN p_strunit character varying DEFAULT NULL::character varying,
	IN p_numqtyin numeric DEFAULT 0,
	IN p_numunitcost numeric DEFAULT 0,
	IN p_numtotalcost numeric DEFAULT 0,
	IN p_original_fslno smallint DEFAULT 0,
	IN p_pstruserid character varying DEFAULT NULL::character varying,
	IN p_strmenuname character varying DEFAULT NULL::character varying,
	IN p_strnote character varying DEFAULT NULL::character varying,
	IN p_strsavingno character varying DEFAULT NULL::character varying,
	IN p_dtpserverdate timestamp without time zone DEFAULT NULL::timestamp without time zone,
	INOUT p_result_cursor refcursor DEFAULT 'cur_beginningstock'::refcursor,
	IN p_strdoctypeno character varying DEFAULT NULL::character varying)
LANGUAGE 'plpgsql'
AS $BODY$
DECLARE
    v_suserid    character varying;
    v_suserdate  timestamp without time zone;
    v_muserid    character varying;
    v_muserdate  timestamp without time zone;
    v_doctypeno  character varying := NULLIF(TRIM(p_strdoctypeno), '');
BEGIN

    IF p_strmode IN ('S', 'M', 'M1') AND v_doctypeno IS NULL THEN
        RAISE EXCEPTION 'p_strdoctypeno is required for mode %. Document: %', p_strmode, p_strdocno;
    END IF;

    IF p_strmode = 'GHD' THEN

        OPEN p_result_cursor FOR
            SELECT
                to_char(fdate, 'YYYY-MM-DD')                   AS fdate,
                fcuserid                                       AS fsuserid,
                to_char(fcuserdate, 'DD Mon YYYY HH24:MI:SS')  AS fsuserdate,
                fmuserid                                       AS fmuserid,
                to_char(fmuserdate, 'DD Mon YYYY HH24:MI:SS')  AS fmuserdate,
                fnote                                          AS fnote
            FROM dbo.tblstocktrans
            WHERE fcoid    = p_pstrcoid
              AND fbrid    = p_strbrid
              AND fdoctype = p_strdoctype;

    ELSIF p_strmode = 'GTL' THEN

        OPEN p_result_cursor FOR
            SELECT
                fslno,
                fitemid,
                funit,
                fqtyin,
                funitcost,
                ftotalcost
            FROM dbo.tblstocktrans
            WHERE fcoid    = p_pstrcoid
              AND fbrid    = p_strbrid
              AND fdoctype = p_strdoctype
            ORDER BY fslno;

    ELSIF p_strmode = 'S' THEN

        INSERT INTO dbo.tblstocktrans (
            fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, fdate, fslno,
            fitemid, funit, fqtyin, funitcost, ftotalcost,
            forigin, fpost, ftransno,
            fcuserid, fcuserdate, fnote, fsavingno, fitemgroupid, fsn
        )
        VALUES (
            p_pstrcoid, p_pstryear, p_strbrid, p_strdoctype, p_strdocno, v_doctypeno, p_dtpdate, p_intslno,
            p_stritemid, p_strunit,
            COALESCE(p_numqtyin, 0), COALESCE(p_numunitcost, 0), COALESCE(p_numtotalcost, 0),
            'UI', p_blnpost, p_strtransno,
            p_pstruserid, COALESCE(p_dtpserverdate, now()), NULLIF(p_strnote, ''), p_strsavingno,
            dbo.getitemgroupid(p_pstrcoid, p_stritemid), 'S'
        );

    ELSIF p_strmode = 'M' THEN

        v_muserid   := p_pstruserid;
        v_muserdate := COALESCE(p_dtpserverdate, now());

        -- the saved-by of the existing lines (the first line's)
        SELECT fcuserid, fcuserdate
          INTO v_suserid, v_suserdate
          FROM dbo.tblstocktrans
         WHERE fcoid    = p_pstrcoid
           AND fbrid    = p_strbrid
           AND fdoctype = p_strdoctype
         ORDER BY fslno
         LIMIT 1;

        UPDATE dbo.tblstocktrans SET
            fdoctypeno = v_doctypeno,
            fdate      = p_dtpdate,
            fcuserid   = v_suserid,
            fcuserdate = v_suserdate,
            fmuserid   = v_muserid,
            fmuserdate = v_muserdate,
            fnote      = NULLIF(p_strnote, ''),
            fsavingno  = COALESCE(fsavingno, p_strsavingno),
            fitemgroupid = COALESCE(fitemgroupid, dbo.getitemgroupid(fcoid, fitemid)),
            fsn        = COALESCE(fsn, 'S')
        WHERE fcoid    = p_pstrcoid
          AND fbrid    = p_strbrid
          AND fdoctype = p_strdoctype;

    ELSIF p_strmode = 'M1' THEN

        UPDATE dbo.tblstocktrans SET
            fdoctypeno = v_doctypeno,
            fslno      = p_intslno,
            fitemid    = p_stritemid,
            fitemgroupid = dbo.getitemgroupid(p_pstrcoid, p_stritemid),
            fsn        = 'S',
            funit      = p_strunit,
            fqtyin     = COALESCE(p_numqtyin, 0),
            funitcost  = COALESCE(p_numunitcost, 0),
            ftotalcost = COALESCE(p_numtotalcost, 0),
            fpost      = p_blnpost,
            ftransno   = p_strtransno,
            fnote      = NULLIF(p_strnote, '')
        WHERE fcoid    = p_pstrcoid
          AND fbrid    = p_strbrid
          AND fdoctype = p_strdoctype
          AND fslno    = p_original_fslno;

    ELSIF p_strmode = 'D1' THEN

        DELETE FROM dbo.tblstocktrans
        WHERE fcoid    = p_pstrcoid
          AND fbrid    = p_strbrid
          AND fdoctype = p_strdoctype
          AND fslno    = p_original_fslno;

    ELSIF p_strmode = 'D' THEN

        DELETE FROM dbo.tblstocktrans
        WHERE fcoid    = p_pstrcoid
          AND fbrid    = p_strbrid
          AND fdoctype = p_strdoctype;

    END IF;

END;
$BODY$;
ALTER PROCEDURE dbo.sp_pagebeginningstock(character varying, character varying, character varying, character varying, character varying, character varying, timestamp without time zone, boolean, character varying, smallint, character varying, character varying, numeric, numeric, numeric, smallint, character varying, character varying, character varying, character varying, timestamp without time zone, refcursor, character varying)
    OWNER TO postgres;

