
-- the version before p_dtpserverdate was added
DROP PROCEDURE IF EXISTS dbo.sp_pagestockadjustment(character varying, character varying, character varying, character varying, character varying, character varying, timestamp without time zone, character varying, smallint, character varying, character varying, numeric, numeric, numeric, numeric, smallint, character varying, refcursor);

-- ... and the version before p_strdoctypeno was added
DROP PROCEDURE IF EXISTS dbo.sp_pagestockadjustment(character varying, character varying, character varying, character varying, character varying, character varying, timestamp without time zone, character varying, smallint, character varying, character varying, numeric, numeric, numeric, numeric, smallint, character varying, timestamp without time zone, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_pagestockadjustment(
    IN    p_strmode          character varying,
    IN    p_pstrcoid         character varying,
    IN    p_pstryear         character varying,
    IN    p_strbrid          character varying,
    IN    p_strdoctype       character varying,
    IN    p_strdocno         character varying,
    IN    p_dtpdate          timestamp without time zone DEFAULT NULL::timestamp without time zone,
    IN    p_strnote          character varying DEFAULT NULL::character varying,
    IN    p_intslno          smallint          DEFAULT 0,
    IN    p_stritemid        character varying DEFAULT NULL::character varying,
    IN    p_strunit          character varying DEFAULT NULL::character varying,
    IN    p_numqtyout        numeric           DEFAULT 0,
    IN    p_numqtyin         numeric           DEFAULT 0,
    IN    p_numunitcost      numeric           DEFAULT 0,
    IN    p_numtotalcost     numeric           DEFAULT 0,
    IN    p_original_fslno   smallint          DEFAULT 0,
    IN    p_pstruserid       character varying DEFAULT NULL::character varying,
    IN    p_dtpserverdate    timestamp without time zone DEFAULT NULL::timestamp without time zone,
    INOUT p_result_cursor    refcursor         DEFAULT 'cur_stockadjustment'::refcursor,
    IN    p_strdoctypeno     character varying DEFAULT NULL::character varying)
 LANGUAGE plpgsql
AS $procedure$
DECLARE
    v_suserid          character varying;
    v_suserdate        timestamp without time zone;
    v_muserid          character varying;
    v_muserdate        timestamp without time zone;
    v_strsavingno character varying;   -- the document's saving transaction number
    v_doctypeno        character varying := NULLIF(TRIM(p_strdoctypeno), '');
BEGIN

    IF p_strmode IN ('S', 'M') AND v_doctypeno IS NULL THEN
        RAISE EXCEPTION 'p_strdoctypeno is required for mode %. Document: %', p_strmode, p_strdocno;
    END IF;

    -- the document's saving transaction number (modes S and M): the one its rows already
    -- carry, or - for a new document - the next one from dbo.getnexttransno
    IF p_strmode IN ('S', 'M') THEN
        SELECT MAX(fsavingno)
          INTO v_strsavingno
          FROM dbo.tblstocktrans
         WHERE fcoid    = p_pstrcoid
           AND fyear    = p_pstryear
           AND fbrid    = p_strbrid
           AND fdoctype = p_strdoctype
           AND fdocno   = p_strdocno;

        IF v_strsavingno IS NULL THEN
            v_strsavingno := dbo.getnexttransno(p_pstrcoid, p_pstryear, p_strbrid, 'S');
        END IF;
    END IF;

    IF p_strmode = 'GHD' THEN

        OPEN p_result_cursor FOR
            SELECT
                to_char(fdate, 'YYYY-MM-DD')                   AS fdate,
                fnote                                          AS fnote,
                fpost                                          AS fpost,
                fcuserid                                       AS fsuserid,
                to_char(fcuserdate, 'DD Mon YYYY HH24:MI:SS')  AS fsuserdate,
                fmuserid                                       AS fmuserid,
                to_char(fmuserdate, 'DD Mon YYYY HH24:MI:SS')  AS fmuserdate
            FROM dbo.tblstocktrans
            WHERE fcoid    = p_pstrcoid
              AND fyear    = p_pstryear
              AND fbrid    = p_strbrid
              AND fdoctype = p_strdoctype
              AND fdocno   = p_strdocno
            ORDER BY fslno
            LIMIT 1;

    ELSIF p_strmode = 'GTL' THEN

        OPEN p_result_cursor FOR
            SELECT
                fslno,
                fitemid,
                funit,
                fqtyin,
                fqtyout,
                funitcost,
                ftotalcost
            FROM dbo.tblstocktrans
            WHERE fcoid    = p_pstrcoid
              AND fyear    = p_pstryear
              AND fbrid    = p_strbrid
              AND fdoctype = p_strdoctype
              AND fdocno   = p_strdocno
            ORDER BY fslno;

    ELSIF p_strmode = 'S' THEN

        INSERT INTO dbo.tblstocktrans (
            fcoid, fyear, fbrid, fdoctype, fdocno, fdate,
            fnote, fslno, fitemid, funit,
            fqtyout, fqtyin, funitcost, ftotalcost, forigin, fpost,
            fcuserid, fcuserdate, fsavingno, fitemgroupid, fdoctypeno
        )
        VALUES (
            p_pstrcoid, p_pstryear, p_strbrid, p_strdoctype, p_strdocno, p_dtpdate,
            NULLIF(p_strnote, ''), p_intslno, p_stritemid, p_strunit,
            COALESCE(p_numqtyout, 0), COALESCE(p_numqtyin, 0),
            COALESCE(p_numunitcost, 0), COALESCE(p_numtotalcost, 0),
            'UI', false,
            p_pstruserid, COALESCE(p_dtpserverdate, now()), v_strsavingno, dbo.getitemgroupid(p_pstrcoid, p_stritemid),
            v_doctypeno
        );

    ELSIF p_strmode = 'M' THEN

        v_muserid   := p_pstruserid;
        v_muserdate := COALESCE(p_dtpserverdate, now());

        -- the saved-by of the existing rows (the first one's)
        SELECT fcuserid, fcuserdate
          INTO v_suserid, v_suserdate
          FROM dbo.tblstocktrans
         WHERE fcoid    = p_pstrcoid
           AND fyear    = p_pstryear
           AND fbrid    = p_strbrid
           AND fdoctype = p_strdoctype
           AND fdocno   = p_strdocno
         ORDER BY fslno
         LIMIT 1;

        UPDATE dbo.tblstocktrans SET
            fdate      = p_dtpdate,
            fnote      = NULLIF(p_strnote, ''),
            fcuserid   = v_suserid,
            fcuserdate = v_suserdate,
            fmuserid   = v_muserid,
            fmuserdate = v_muserdate,
            fsavingno = COALESCE(fsavingno, v_strsavingno),
            fitemgroupid = COALESCE(fitemgroupid, dbo.getitemgroupid(fcoid, fitemid)),
            fdoctypeno = v_doctypeno
        WHERE fcoid    = p_pstrcoid
          AND fyear    = p_pstryear
          AND fbrid    = p_strbrid
          AND fdoctype = p_strdoctype
          AND fdocno   = p_strdocno;

    ELSIF p_strmode = 'M1' THEN

        UPDATE dbo.tblstocktrans SET
            fslno      = p_intslno,
            fitemid    = p_stritemid,
            fitemgroupid = dbo.getitemgroupid(p_pstrcoid, p_stritemid),
            funit      = p_strunit,
            fqtyout    = COALESCE(p_numqtyout, 0),
            fqtyin     = COALESCE(p_numqtyin, 0),
            funitcost  = COALESCE(p_numunitcost, 0),
            ftotalcost = COALESCE(p_numtotalcost, 0)
        WHERE fcoid    = p_pstrcoid
          AND fyear    = p_pstryear
          AND fbrid    = p_strbrid
          AND fdoctype = p_strdoctype
          AND fdocno   = p_strdocno
          AND fslno    = p_original_fslno;

    ELSIF p_strmode = 'D1' THEN

        DELETE FROM dbo.tblstocktrans
        WHERE fcoid    = p_pstrcoid
          AND fyear    = p_pstryear
          AND fbrid    = p_strbrid
          AND fdoctype = p_strdoctype
          AND fdocno   = p_strdocno
          AND fslno    = p_original_fslno;

    ELSIF p_strmode = 'D' THEN

        DELETE FROM dbo.tblstocktrans
        WHERE fcoid    = p_pstrcoid
          AND fyear    = p_pstryear
          AND fbrid    = p_strbrid
          AND fdoctype = p_strdoctype
          AND fdocno   = p_strdocno;

        -- as in the original: the finance rows of the document
        DELETE FROM dbo.tblfintrans
        WHERE fcoid    = p_pstrcoid
          AND fyear    = p_pstryear
          AND fbrid    = p_strbrid
          AND fdoctype = p_strdoctype
          AND fdocno   = p_strdocno;

    END IF;

END;
$procedure$;
