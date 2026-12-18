DROP PROCEDURE IF EXISTS dbo.sp_pagestockadjustmentpost(character varying, character varying, character varying, character varying, character varying, character varying, character varying);

CREATE OR REPLACE PROCEDURE dbo.sp_pagestockadjustmentpost(
    IN p_strmode    varchar(1),
    IN p_pstrcoid   varchar(3),
    IN p_pstryear   varchar(4),
    IN p_strbrid    varchar(3),
    IN p_strdoctype varchar(5),
    IN p_strdocno   varchar(15),
    IN p_pstruserid varchar(20) DEFAULT NULL,
    IN p_dtpserverdate timestamp DEFAULT NULL
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_dtpdate           timestamp without time zone;
    v_stryear           varchar(4);          -- the year of the document's date (finance lines)
    v_stritemid         varchar(40);
    v_numqtyin          numeric(18,3);
    v_numqtyout         numeric(18,3);
    v_numunitcost       numeric(18,4);
    v_numcostofstock    numeric(18,4) := 0;
    v_strstockaccountid varchar(12);
    v_stradjaccountid   varchar(12);
    v_strccid           varchar(8);
    v_strdescription    varchar(100);
    v_strpostingno varchar(9);          -- the posting transaction number
    v_doctypeno         varchar(20);    -- the document's fdoctypeno, for the finance rows
    v_intlines          integer := 0;
    v_row               record;
BEGIN
    IF upper(p_strdoctype) <> 'ADJ' THEN
        RAISE EXCEPTION 'sp_pagestockadjustmentpost supports document type ADJ only';
    END IF;

    -- RE-POST CHANGE 1: 'R' (re-post) is accepted as well as 'P' (post)
    IF upper(p_strmode) NOT IN ('P', 'R') THEN
        RAISE EXCEPTION 'Invalid mode %. Use P (post) or R (re-post)', p_strmode;
    END IF;

    -- the branch's accounts first: without them nothing is posted
    v_strstockaccountid := dbo.getstockaccountid(p_pstrcoid, p_strbrid);
    v_stradjaccountid   := dbo.getstockadjaccountid(p_pstrcoid, p_strbrid);

    IF COALESCE(v_strstockaccountid, '') = '' THEN
        RAISE EXCEPTION 'The Stock Account of the Branch % is not set (Set Posting Account)', p_strbrid;
    END IF;

    IF COALESCE(v_stradjaccountid, '') = '' THEN
        RAISE EXCEPTION 'The Stock Adjustment Account of the Branch % is not set (Set Posting Account)', p_strbrid;
    END IF;

    FOR v_row IN
        SELECT t.fslno,
               t.fdate,
               t.fitemid,
               COALESCE(t.fqtyin, 0)  AS qtyin,
               COALESCE(t.fqtyout, 0) AS qtyout
        FROM dbo.tblstocktrans t
        WHERE t.fcoid    = p_pstrcoid
          AND t.fyear    = p_pstryear
          AND t.fbrid    = p_strbrid
          AND t.fdoctype = p_strdoctype
          AND t.fdocno   = p_strdocno
          -- RE-POST CHANGE 2: P takes the lines not posted yet, R the lines already posted
          AND COALESCE(t.fpost, false) = (upper(p_strmode) = 'R')
        ORDER BY t.fslno
    LOOP
        v_dtpdate     := v_row.fdate;
        v_stritemid   := v_row.fitemid;
        v_numqtyin    := v_row.qtyin;
        v_numqtyout   := v_row.qtyout;
        v_intlines    := v_intlines + 1;

        -- 1. the stock row of the branch, when missing
        INSERT INTO dbo.tblstockcontrol (fcoid, fyear, fbrid, fitemid, fcuserid, fcuserdate)
        SELECT p_pstrcoid, p_pstryear, p_strbrid, v_stritemid, p_pstruserid, COALESCE(p_dtpserverdate, now())
        WHERE NOT EXISTS (
            SELECT 1 FROM dbo.tblstockcontrol
            WHERE fcoid = p_pstrcoid AND fyear = p_pstryear
              AND fbrid = p_strbrid AND fitemid = v_stritemid
        );

        -- 2. the unit cost of the branch, written onto the line
        SELECT COALESCE(sc.funitcost, 0)
          INTO v_numunitcost
          FROM dbo.tblstockcontrol sc
         WHERE sc.fcoid   = p_pstrcoid
           AND sc.fyear   = p_pstryear
           AND sc.fbrid   = p_strbrid
           AND sc.fitemid = v_stritemid;

        UPDATE dbo.tblstocktrans
           SET funitcost  = v_numunitcost,
               ftotalcost = (v_numqtyin - v_numqtyout) * v_numunitcost
         WHERE fcoid    = p_pstrcoid
           AND fyear    = p_pstryear
           AND fbrid    = p_strbrid
           AND fdoctype = p_strdoctype
           AND fdocno   = p_strdocno
           AND fslno    = v_row.fslno;

        -- 3. the cost of everything adjusted (for the finance lines)
        v_numcostofstock := v_numcostofstock + ((v_numqtyout - v_numqtyin) * v_numunitcost);

        -- 4. the stock the item had before this line is kept, then the stock moves;
        --    the cost stays
        UPDATE dbo.tblstockcontrol
           SET fpreviousstock = COALESCE(fstock, 0)
         WHERE fcoid   = p_pstrcoid
           AND fyear   = p_pstryear
           AND fbrid   = p_strbrid
           AND fitemid = v_stritemid;

        UPDATE dbo.tblstockcontrol
           SET fstock = COALESCE(fstock, 0) + (v_numqtyin - v_numqtyout)
         WHERE fcoid   = p_pstrcoid
           AND fyear   = p_pstryear
           AND fbrid   = p_strbrid
           AND fitemid = v_stritemid;
    END LOOP;

    -- nothing to post (wrong number, or already posted)
    IF v_intlines = 0 THEN
        RAISE EXCEPTION
            'No eligible stock transactions found for company %, year %, branch %, document type %, document number %',
            p_pstrcoid, p_pstryear, p_strbrid, p_strdoctype, p_strdocno;
    END IF;

    v_stryear        := to_char(v_dtpdate, 'YYYY');

    -- RE-POST CHANGE 3: a re-post (R) does not insert the finance lines again - it UPDATES the two that are there with
    -- the new cost (line 1 the stock account, line 2 the adjustment account, the same sides as the post below). The
    -- posting number and the posted flag stay as they are.
    IF upper(p_strmode) = 'R' THEN
        UPDATE dbo.tblfintrans
           SET fdebit  = CASE WHEN v_numcostofstock < 0 THEN COALESCE(ABS(v_numcostofstock), 0) ELSE 0 END,
               fcredit = CASE WHEN v_numcostofstock < 0 THEN 0 ELSE COALESCE(v_numcostofstock, 0) END
         WHERE fcoid    = p_pstrcoid
           AND fyear    = v_stryear
           AND fbrid    = p_strbrid
           AND fdoctype = p_strdoctype
           AND fdocno   = p_strdocno
           AND fslno    = 1;

        UPDATE dbo.tblfintrans
           SET fdebit  = CASE WHEN v_numcostofstock < 0 THEN 0 ELSE COALESCE(v_numcostofstock, 0) END,
               fcredit = CASE WHEN v_numcostofstock < 0 THEN COALESCE(ABS(v_numcostofstock), 0) ELSE 0 END
         WHERE fcoid    = p_pstrcoid
           AND fyear    = v_stryear
           AND fbrid    = p_strbrid
           AND fdoctype = p_strdoctype
           AND fdocno   = p_strdocno
           AND fslno    = 2;

        RETURN;
    END IF;

    -- the finance lines
    v_strdescription := 'Stock Adjustment ' || p_strdocno;

    SELECT MAX(st.fdoctypeno)
      INTO v_doctypeno
      FROM dbo.tblstocktrans st
     WHERE st.fcoid    = p_pstrcoid
       AND st.fyear    = p_pstryear
       AND st.fbrid    = p_strbrid
       AND st.fdoctype = p_strdoctype
       AND st.fdocno   = p_strdocno;

    -- line 1: the stock account
    IF dbo.isincomeorexpense(p_pstrcoid, v_strstockaccountid) THEN
        v_strccid := p_strbrid;
    ELSE
        v_strccid := '';
    END IF;

    INSERT INTO dbo.tblfintrans (
        fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, fdate, fdescription, fslno,
        faccountid,fgaccountid, fccid, fdebit, fcredit, fpost, forigin, fyearclose,   -- SYNC: fgaccountid
        fcuserid, fcuserdate
    )
    VALUES (
        p_pstrcoid, v_stryear, p_strbrid, p_strdoctype, p_strdocno, v_doctypeno, v_dtpdate, v_strdescription, 1,
        v_strstockaccountid,dbo.getgaccountid(p_pstrcoid,v_strstockaccountid), v_strccid,
        CASE WHEN v_numcostofstock < 0 THEN COALESCE(ABS(v_numcostofstock), 0) ELSE 0 END,
        CASE WHEN v_numcostofstock < 0 THEN 0 ELSE COALESCE(v_numcostofstock, 0) END,
        true, 'GP', false,
        p_pstruserid, COALESCE(p_dtpserverdate, now())
    );

    -- line 2: the stock adjustment account (the opposite side)
    IF dbo.isincomeorexpense(p_pstrcoid, v_stradjaccountid) THEN
        v_strccid := p_strbrid;
    ELSE
        v_strccid := '';
    END IF;

    INSERT INTO dbo.tblfintrans (
        fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, fdate, fdescription, fslno,
        faccountid,fgaccountid, fccid, fdebit, fcredit, fpost, forigin, fyearclose,   -- SYNC: fgaccountid
        fcuserid, fcuserdate
    )
    VALUES (
        p_pstrcoid, v_stryear, p_strbrid, p_strdoctype, p_strdocno, v_doctypeno, v_dtpdate, v_strdescription, 2,
        v_stradjaccountid,dbo.getgaccountid(p_pstrcoid,v_stradjaccountid), v_strccid,
        CASE WHEN v_numcostofstock < 0 THEN 0 ELSE COALESCE(v_numcostofstock, 0) END,
        CASE WHEN v_numcostofstock < 0 THEN COALESCE(ABS(v_numcostofstock), 0) ELSE 0 END,
        true, 'GP', false,
        p_pstruserid, COALESCE(p_dtpserverdate, now())
    );

    -- the posting transaction number: one for the whole document
    v_strpostingno := dbo.getnexttransno(p_pstrcoid, p_pstryear, p_strbrid, 'P');

    -- every line is posted
    UPDATE dbo.tblstocktrans
       SET fpost = true,
           fpostingno = COALESCE(fpostingno, v_strpostingno)
     WHERE fcoid    = p_pstrcoid
       AND fyear    = p_pstryear
       AND fbrid    = p_strbrid
       AND fdoctype = p_strdoctype
       AND fdocno   = p_strdocno;
END;
$$;
