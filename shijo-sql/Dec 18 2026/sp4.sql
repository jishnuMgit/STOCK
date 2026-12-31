DROP PROCEDURE IF EXISTS dbo.sp_pagestocktransfer(character varying, character varying, smallint, character varying, character varying, character varying, character varying, character varying, timestamp without time zone, numeric, character varying, numeric, smallint, character varying, character varying, numeric, numeric, numeric, smallint, character varying, character varying, refcursor);

DROP PROCEDURE IF EXISTS dbo.sp_pagestocktransferpage(character varying, character varying, smallint, character varying, character varying, character varying, character varying, character varying, timestamp without time zone, numeric, character varying, numeric, smallint, character varying, character varying, numeric, numeric, numeric, smallint, character varying, character varying, refcursor);

-- ... and the version before p_dtpserverdate was added
DROP PROCEDURE IF EXISTS dbo.sp_pagestocktransferpage(character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, timestamp without time zone, numeric, character varying, numeric, smallint, character varying, character varying, numeric, numeric, numeric, smallint, character varying, character varying, refcursor);

-- ... and the version before p_strdoctypeno was added
DROP PROCEDURE IF EXISTS dbo.sp_pagestocktransferpage(character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, timestamp without time zone, numeric, character varying, numeric, smallint, character varying, character varying, numeric, numeric, numeric, smallint, character varying, character varying, timestamp without time zone, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_pagestocktransferpage(
    IN    p_strmode          character varying,
    IN    p_pstrcoid         character varying,
    IN    p_pstryear         character varying,
    IN    p_strstbrid        character varying,
    IN    p_strdoctype       character varying,
    IN    p_strdoctypeg      character varying,
    IN    p_strdocno         character varying,
    IN    p_strtobrid        character varying DEFAULT NULL::character varying,
    IN    p_dtpdate          timestamp without time zone DEFAULT NULL::timestamp without time zone,
    IN    p_numtransexpense  numeric           DEFAULT 0,
    IN    p_strdnno          character varying DEFAULT NULL::character varying,
    IN    p_numdocamt        numeric           DEFAULT 0,
    IN    p_intslno          smallint          DEFAULT 0,
    IN    p_stritemid        character varying DEFAULT NULL::character varying,
    IN    p_strunit          character varying DEFAULT NULL::character varying,
    IN    p_numqtyout        numeric           DEFAULT 0,
    IN    p_numunitcost      numeric           DEFAULT 0,
    IN    p_numtotalcost     numeric           DEFAULT 0,
    IN    p_original_fslno   smallint          DEFAULT 0,
    IN    p_strnote          character varying DEFAULT NULL::character varying,
    IN    p_pstruserid       character varying DEFAULT NULL::character varying,
    IN    p_dtpserverdate    timestamp without time zone DEFAULT NULL::timestamp without time zone,
    INOUT p_result_cursor    refcursor         DEFAULT 'cur_stocktransfer'::refcursor,
    IN    p_strdoctypeno     character varying DEFAULT NULL::character varying)
 LANGUAGE plpgsql
AS $procedure$
DECLARE
    v_suserid    character varying;
    v_suserdate  timestamp without time zone;
    v_muserid    character varying;
    v_muserdate  timestamp without time zone;
    v_strsavingno character varying;   -- the document's saving transaction number
    v_doctypeno  character varying := NULLIF(TRIM(p_strdoctypeno), '');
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
           AND fstbrid  = p_strstbrid
           AND fdoctype = p_strdoctype
           AND fdocno   = p_strdocno;

        IF v_strsavingno IS NULL THEN
            v_strsavingno := dbo.getnexttransno(p_pstrcoid, p_pstryear, p_strstbrid, 'S');
        END IF;
    END IF;

    IF p_strmode = 'GHD' THEN

        OPEN p_result_cursor FOR
            SELECT
                fsttobrid                                      AS fsttobrid,
                to_char(fdate, 'YYYY-MM-DD')                   AS fdate,
                -- COALESCE(fstexpamt, 0)                      AS fstexpamt,   (no such column)
                -- fdnno                                       AS fdnno,       (no such column)
                fnote                                          AS fnote,
                fpost                                          AS fpost,
                fcuserid                                       AS fsuserid,
                to_char(fcuserdate, 'DD Mon YYYY HH24:MI:SS')  AS fsuserdate,
                fmuserid                                       AS fmuserid,
                to_char(fmuserdate, 'DD Mon YYYY HH24:MI:SS')  AS fmuserdate
            FROM dbo.tblstocktrans
            WHERE fcoid    = p_pstrcoid
              AND fyear    = p_pstryear
              AND fstbrid  = p_strstbrid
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
                fqtyout,
                funitcost,
                ftotalcost
            FROM dbo.tblstocktrans
            WHERE fcoid    = p_pstrcoid
              AND fyear    = p_pstryear
              AND fstbrid  = p_strstbrid
              AND fdoctype = p_strdoctype
              AND fdocno   = p_strdocno
            ORDER BY fslno;

    ELSIF p_strmode = 'S' THEN

        -- the OUT row: the From branch
        INSERT INTO dbo.tblstocktrans (
            fcoid, fyear, fbrid, fdoctype, fdocno, fstbrid, fsttobrid, fdate,
            fnote, fslno, fitemid, funit,   -- fstexpamt, fdnno: no such columns
            fqtyout, funitcost, ftotalcost, fdocamt, forigin, fpost,
            fcuserid, fcuserdate, fsavingno, fitemgroupid, fsn, fdoctypeno
        )
        VALUES (
            p_pstrcoid, p_pstryear, p_strstbrid, p_strdoctype, p_strdocno, p_strstbrid, p_strtobrid, p_dtpdate,
            NULLIF(p_strnote, ''), p_intslno, p_stritemid, p_strunit,
            COALESCE(p_numqtyout, 0), COALESCE(p_numunitcost, 0), COALESCE(p_numtotalcost, 0), COALESCE(p_numdocamt, 0),
            'UI', false,
            p_pstruserid, COALESCE(p_dtpserverdate, now()), v_strsavingno, dbo.getitemgroupid(p_pstrcoid, p_stritemid), 'S',
            v_doctypeno
        );

        -- the IN row (generated): the To branch
        INSERT INTO dbo.tblstocktrans (
            fcoid, fyear, fbrid, fdoctype, fdocno, fstbrid, fsttobrid, fdate,
            fnote, fslno, fitemid, funit,   -- fstexpamt, fdnno: no such columns
            fqtyin, funitcost, ftotalcost, fdocamt, forigin, fpost,
            fcuserid, fcuserdate, fsavingno, fitemgroupid, fsn, fdoctypeno
        )
        VALUES (
            p_pstrcoid, p_pstryear, p_strtobrid, p_strdoctypeg, p_strdocno, p_strstbrid, p_strtobrid, p_dtpdate,
            NULLIF(p_strnote, ''), p_intslno, p_stritemid, p_strunit,
            COALESCE(p_numqtyout, 0), COALESCE(p_numunitcost, 0), COALESCE(p_numtotalcost, 0), COALESCE(p_numdocamt, 0),
            'GS', false,
            p_pstruserid, COALESCE(p_dtpserverdate, now()), v_strsavingno, dbo.getitemgroupid(p_pstrcoid, p_stritemid), 'S',
            v_doctypeno   -- the same on the IN row: it is the same transfer
        );

    ELSIF p_strmode = 'M' THEN

        v_muserid   := p_pstruserid;
        v_muserdate := COALESCE(p_dtpserverdate, now());

        -- the saved-by of the existing OUT rows (the first one's)
        SELECT fcuserid, fcuserdate
          INTO v_suserid, v_suserdate
          FROM dbo.tblstocktrans
         WHERE fcoid    = p_pstrcoid
           AND fyear    = p_pstryear
           AND fstbrid  = p_strstbrid
           AND fdoctype = p_strdoctype
           AND fdocno   = p_strdocno
         ORDER BY fslno
         LIMIT 1;

        -- the OUT rows
        UPDATE dbo.tblstocktrans SET
            fbrid      = p_strstbrid,
            fsttobrid  = p_strtobrid,
            fdate      = p_dtpdate,
            -- fstexpamt  = COALESCE(p_numtransexpense, 0),   (no such column)
            -- fdnno      = p_strdnno,                        (no such column)
            fdocamt    = COALESCE(p_numdocamt, 0),
            fnote      = NULLIF(p_strnote, ''),
            fcuserid   = v_suserid,
            fcuserdate = v_suserdate,
            fmuserid   = v_muserid,
            fmuserdate = v_muserdate,
            fsavingno = COALESCE(fsavingno, v_strsavingno),
            fitemgroupid = COALESCE(fitemgroupid, dbo.getitemgroupid(fcoid, fitemid)),
            fsn = COALESCE(fsn, 'S'),
            fdoctypeno = v_doctypeno
        WHERE fcoid    = p_pstrcoid
          AND fyear    = p_pstryear
          AND fstbrid  = p_strstbrid
          AND fdoctype = p_strdoctype
          AND fdocno   = p_strdocno;

        -- the IN rows: they follow the (possibly changed) To branch
        UPDATE dbo.tblstocktrans SET
            fbrid      = p_strtobrid,
            fsttobrid  = p_strtobrid,
            fdate      = p_dtpdate,
            -- fstexpamt  = COALESCE(p_numtransexpense, 0),   (no such column)
            -- fdnno      = p_strdnno,                        (no such column)
            fdocamt    = COALESCE(p_numdocamt, 0),
            fnote      = NULLIF(p_strnote, ''),
            fcuserid   = v_suserid,
            fcuserdate = v_suserdate,
            fmuserid   = v_muserid,
            fmuserdate = v_muserdate,
            fsavingno = COALESCE(fsavingno, v_strsavingno),
            fitemgroupid = COALESCE(fitemgroupid, dbo.getitemgroupid(fcoid, fitemid)),
            fsn = COALESCE(fsn, 'S'),
            fdoctypeno = v_doctypeno
        WHERE fcoid    = p_pstrcoid
          AND fyear    = p_pstryear
          AND fstbrid  = p_strstbrid
          AND fdoctype = p_strdoctypeg
          AND fdocno   = p_strdocno;

    ELSIF p_strmode = 'M1' THEN

        UPDATE dbo.tblstocktrans SET
            fslno      = p_intslno,
            fitemid    = p_stritemid,
            fitemgroupid = dbo.getitemgroupid(p_pstrcoid, p_stritemid),
            fsn        = 'S',
            funit      = p_strunit,
            fqtyout    = COALESCE(p_numqtyout, 0),
            funitcost  = COALESCE(p_numunitcost, 0),
            ftotalcost = COALESCE(p_numtotalcost, 0)
        WHERE fcoid    = p_pstrcoid
          AND fyear    = p_pstryear
          AND fstbrid  = p_strstbrid
          AND fdoctype = p_strdoctype
          AND fdocno   = p_strdocno
          AND fslno    = p_original_fslno;

        UPDATE dbo.tblstocktrans SET
            fslno      = p_intslno,
            fitemid    = p_stritemid,
            fitemgroupid = dbo.getitemgroupid(p_pstrcoid, p_stritemid),
            fsn        = 'S',
            funit      = p_strunit,
            fqtyin     = COALESCE(p_numqtyout, 0),
            funitcost  = COALESCE(p_numunitcost, 0),
            ftotalcost = COALESCE(p_numtotalcost, 0)
        WHERE fcoid    = p_pstrcoid
          AND fyear    = p_pstryear
          AND fstbrid  = p_strstbrid
          AND fdoctype = p_strdoctypeg
          AND fdocno   = p_strdocno
          AND fslno    = p_original_fslno;

    ELSIF p_strmode = 'D1' THEN

        DELETE FROM dbo.tblstocktrans
        WHERE fcoid    = p_pstrcoid
          AND fyear    = p_pstryear
          AND fstbrid  = p_strstbrid
          AND fdoctype = p_strdoctype
          AND fdocno   = p_strdocno
          AND fslno    = p_original_fslno;

        DELETE FROM dbo.tblstocktrans
        WHERE fcoid    = p_pstrcoid
          AND fyear    = p_pstryear
          AND fstbrid  = p_strstbrid
          AND fdoctype = p_strdoctypeg
          AND fdocno   = p_strdocno
          AND fslno    = p_original_fslno;

    ELSIF p_strmode = 'D' THEN

        DELETE FROM dbo.tblstocktrans
        WHERE fcoid    = p_pstrcoid
          AND fyear    = p_pstryear
          AND fstbrid  = p_strstbrid
          AND fdoctype = p_strdoctype
          AND fdocno   = p_strdocno;

        DELETE FROM dbo.tblstocktrans
        WHERE fcoid    = p_pstrcoid
          AND fyear    = p_pstryear
          AND fstbrid  = p_strstbrid
          AND fdoctype = p_strdoctypeg
          AND fdocno   = p_strdocno;

        -- as in the original: the finance rows of both doc types, by the From branch
        DELETE FROM dbo.tblfintrans
        WHERE fcoid    = p_pstrcoid
          AND fyear    = p_pstryear
          AND fbrid    = p_strstbrid
          AND fdoctype = p_strdoctype
          AND fdocno   = p_strdocno;

        DELETE FROM dbo.tblfintrans
        WHERE fcoid    = p_pstrcoid
          AND fyear    = p_pstryear
          AND fbrid    = p_strstbrid
          AND fdoctype = p_strdoctypeg
          AND fdocno   = p_strdocno;

    END IF;

END;
$procedure$;
