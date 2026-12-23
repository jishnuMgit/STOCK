-- =====================================================================
-- dbo.tblyear.fyear is now varchar(4) (it was smallint):
--   ALTER TABLE dbo.tblyear ALTER COLUMN fyear TYPE varchar(4) USING fyear::varchar(4);
-- This file updates everything in the database that reads it, and fixes the Finance Year Close.
-- Run it once, after the ALTER TABLE.
--
--   1  getrplaccountid                 the column is fgph (fgrouporhead does not exist)
--   2  fillyear                        returns the year as a number again, so the screens that use it need no change
--   3  sp_pageyear                     takes p_stryear (the text the backend already sends) instead of p_intyear
--   4  sp_get_non_year_closed_branch   compares the year as text
--   5  sp_pageyearclose                year compared as text; true/false columns and functions no longer compared with 1/0;
--                                      the opening rows use fcuserid / fcuserdate (fintdocno, fuserid, fuserdate do not exist)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1  getrplaccountid
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION dbo.getrplaccountid(pstrcoid character varying)
 RETURNS character varying
 LANGUAGE plpgsql
AS $function$
DECLARE
    strResult VARCHAR(12);
BEGIN

    SELECT fAccountID
    INTO strResult
    FROM dbo.tblFinSetting
    WHERE fCoID = pstrcoid
      AND fType = 'RP&L'
      AND fGPH = 'H';

    RETURN strResult;

END;
$function$;

-- ---------------------------------------------------------------------
-- 2  fillyear
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION dbo.fillyear(p_strcoid character varying)
 RETURNS TABLE(fyear smallint)
 LANGUAGE plpgsql
AS $function$
BEGIN

    RETURN QUERY
        SELECT DISTINCT
            t.fyear::smallint
        FROM dbo.tblyear t
        WHERE t.fcoid = p_strcoid
        ORDER BY 1;

END;
$function$;

-- ---------------------------------------------------------------------
-- 3  sp_pageyear
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS dbo.sp_pageyear(varchar, varchar, varchar, smallint, varchar, refcursor);
DROP PROCEDURE IF EXISTS dbo.sp_pageyear(varchar, varchar, varchar, smallint, varchar, timestamp, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_pageyear(IN p_strmode character varying, IN p_pstrcoid character varying, IN p_strbrid character varying DEFAULT NULL::character varying, IN p_stryear character varying DEFAULT ''::character varying, IN p_pstruserid character varying DEFAULT NULL::character varying, IN p_dtpserverdate timestamp without time zone DEFAULT NULL::timestamp without time zone, INOUT p_result_cursor refcursor DEFAULT 'cur_year'::refcursor)
 LANGUAGE plpgsql
AS $procedure$
begin

    if p_strmode = 'G' then

        open p_result_cursor for
            select
                y.fbrid,
                y.fyear
            from dbo.tblyear y
            where y.fcoid = p_pstrcoid
              and y.fyearclosestatus = 'Open'
            order by y.fbrid, y.fyear;

    elsif p_strmode = 'S' then

        if exists (
            select 1 from dbo.tblyear
            where fcoid = p_pstrcoid
              and fyear = p_stryear
              and fbrid = p_strbrid
        ) then

            update dbo.tblyear
            set fyearclosestatus = 'Open',
                fyearclosestatusid = 'O',
                fmuserid = p_pstruserid,
                fmuserdate = coalesce(p_dtpserverdate, now())
            where fcoid = p_pstrcoid
              and fyear = p_stryear
              and fbrid = p_strbrid;

        else

            insert into dbo.tblyear
                (fcoid, fyear, fbrid, fyearclosestatus, fyearclosestatusid,
                 fcuserid, fcuserdate)
            values
                (p_pstrcoid, p_stryear, p_strbrid, 'Open', 'O',
                 p_pstruserid, coalesce(p_dtpserverdate, now()));

        end if;

    elsif p_strmode = 'D' then

        delete from dbo.tblyear
        where fcoid = p_pstrcoid
          and fbrid = p_strbrid
          and fyear = p_stryear
          and fyearclosestatus = 'Open';

    end if;

end;
$procedure$;

-- ---------------------------------------------------------------------
-- 4  sp_get_non_year_closed_branch
-- ---------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE dbo.sp_get_non_year_closed_branch(IN p_coid character varying DEFAULT NULL::character varying, IN p_year smallint DEFAULT 0, IN p_userid character varying DEFAULT NULL::character varying, IN p_update20211203 boolean DEFAULT false, IN p_update20220329 boolean DEFAULT false, IN p_update20220531 boolean DEFAULT false)
 LANGUAGE plpgsql
AS $procedure$
DECLARE
    v_int_prm_closed_br_count INT := 0;
    v_int_need_year_close_br_count INT := 0;
BEGIN

    -- Create temporary table
    CREATE TEMP TABLE tmp_tbl_branch (
        fCoID              VARCHAR(3),
        fYear              VARCHAR(4) DEFAULT '',
        fBrID              VARCHAR(3),
        fBrName            VARCHAR(40),
        fNeedYearClose     BOOLEAN DEFAULT FALSE,
        fPositionNo        SMALLINT DEFAULT 0,
        fWareHouse         BOOLEAN DEFAULT FALSE,
        fYearCloseStatus   VARCHAR(20)
    ) ON COMMIT DROP;


    -- Insert branch/year information
    INSERT INTO tmp_tbl_branch
    (
        fCoID,
        fYear,
        fBrID,
        fBrName,
        fNeedYearClose,
        fPositionNo,
        fYearCloseStatus,
        fWareHouse
    )
    SELECT
        a.fCoID,
        b.fYear,
        a.fBrID,
        a.fBrName,
        a.fNeedYearClose,
        a.fPositionNo,
        COALESCE(b.fYearCloseStatus, 'Open') AS fYearCloseStatus,
        COALESCE(a.fWareHouse, FALSE) AS fWareHouse
    FROM tblBranch a
    LEFT JOIN tblYear b
        ON a.fCoID = b.fCoID
       AND a.fBrID = b.fBrID
       AND b.fYear = p_year::VARCHAR
    WHERE a.fCoID = p_coid
    ORDER BY a.fPositionNo, a.fBrID;


    -- Branch Count: fNeedYearClose = TRUE
    SELECT COUNT(fBrID)
    INTO v_int_need_year_close_br_count
    FROM tmp_tbl_branch
    WHERE fNeedYearClose = TRUE;


    -- Count of branches needing year close
    -- and permanently closed
    SELECT COUNT(fBrID)
    INTO v_int_prm_closed_br_count
    FROM tmp_tbl_branch
    WHERE fNeedYearClose = TRUE
      AND fYearCloseStatus = 'Permanently Closed';


    -- If only one branch needs year close
    -- and that branch is permanently closed,
    -- mark all branches as permanently closed
    IF v_int_need_year_close_br_count = 1
       AND v_int_prm_closed_br_count = 1
    THEN

        UPDATE tmp_tbl_branch
        SET fYearCloseStatus = 'Permanently Closed';

    END IF;


    -- ADMIN can see all branches
    IF p_userid = 'ADMIN' THEN

        SELECT
            fCoID,
            fYear,
            fBrID,
            fBrName,
            fNeedYearClose,
            fYearCloseStatus,
            fWareHouse
        FROM tmp_tbl_branch
        ORDER BY fPositionNo, fBrID;

    ELSE

        -- Normal user can see only permitted branches
        SELECT
            t.fCoID,
            t.fYear,
            t.fBrID,
            t.fBrName,
            t.fNeedYearClose,
            t.fYearCloseStatus,
            t.fWareHouse
        FROM tmp_tbl_branch t
        WHERE t.fBrID IN
        (
            SELECT ur.fBrID
            FROM tblUserRightCoBranch ur
            WHERE ur.fCoID = p_coid
              AND ur.fUserID = p_userid
        )
        ORDER BY t.fPositionNo, t.fBrID;

    END IF;

END;
$procedure$;

-- ---------------------------------------------------------------------
-- 5  sp_pageyearclose
-- ---------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE dbo.sp_pageyearclose(IN pstrcoid character varying, IN stryear character varying, IN strbrid character varying, IN stryearclosestatus character varying, IN stryearclosestatusid character varying, IN gstruserid character varying)
 LANGUAGE plpgsql
AS $procedure$
DECLARE
    intNextYear SMALLINT;
    strRPLAccountID VARCHAR(12);
    numPreviousProfit NUMERIC(18,2);
    numProfit NUMERIC(18,2);
    numOPBal NUMERIC(18,2);
    strYCMT VARCHAR(2);
    strUserInfo VARCHAR(50);
BEGIN

    -- Get Year Closing Method
    strYCMT := dbo.getycMethod(pstrcoid);

    -- Get Retained Profit/Loss Account
    strRPLAccountID := dbo.getrplaccountid(pstrcoid);

    -- Calculate Profit/Loss
    SELECT COALESCE(
        SUM(COALESCE(fDebit, 0) - COALESCE(fCredit, 0)),
        0
    )
    INTO numProfit
    FROM dbo.tblFinTrans
    WHERE fCoID = pstrcoid
      AND fYear = stryear
      AND (
          dbo.IsIncome(pstrcoid, fAccountID)
          OR dbo.IsExpense(pstrcoid, fAccountID)
      );

    intNextYear := stryear::SMALLINT + 1;

    -- Temporary Table
    CREATE TEMP TABLE IF NOT EXISTS tblYearCloseBal
    (
        fCoID VARCHAR(3),
        fYear VARCHAR(4),
        fBrID VARCHAR(3),
        fSlNo SMALLINT DEFAULT 0,
        fDate TIMESTAMP,
        fAccountID VARCHAR(12),
        fCCID VARCHAR(8) DEFAULT '',
        fDebit NUMERIC(18,2) DEFAULT 0,
        fCredit NUMERIC(18,2) DEFAULT 0,
        fDrCr NUMERIC(18,2) DEFAULT 0
    ) ON COMMIT DROP;

    TRUNCATE TABLE tblYearCloseBal;

    -- Get Asset and Liability Opening Balances
    INSERT INTO tblYearCloseBal
    (
        fCoID,
        fYear,
        fBrID,
        fDate,
        fAccountID,
        fDrCr
    )
    SELECT
        pstrcoid,
        intNextYear,
        strbrid,
        MAKE_DATE(intNextYear, 1, 1),
        fAccountID,
        SUM(COALESCE(fDebit, 0) - COALESCE(fCredit, 0))
    FROM dbo.tblFinTrans
    WHERE fCoID = pstrcoid
      AND fYear = stryear
      AND (
          dbo.IsAsset(pstrcoid, fAccountID)
          OR dbo.IsLiability(pstrcoid, fAccountID)
      )
    GROUP BY fCoID, fAccountID
    HAVING SUM(COALESCE(fDebit, 0) - COALESCE(fCredit, 0)) <> 0;

    -- Get Previous Retained Profit
    SELECT COALESCE(fDrCr, 0)
    INTO numPreviousProfit
    FROM tblYearCloseBal
    WHERE fCoID = pstrcoid
      AND fYear = intNextYear::VARCHAR
      AND fAccountID = strRPLAccountID;

    numPreviousProfit := COALESCE(numPreviousProfit, 0);

    -- Remove Existing Retained Profit Account
    DELETE FROM tblYearCloseBal
    WHERE fCoID = pstrcoid
      AND fYear = intNextYear::VARCHAR
      AND fAccountID = strRPLAccountID;

    -- Add Previous Profit and Current Profit
    numProfit := numPreviousProfit + numProfit;

    IF numProfit <> 0 THEN

        INSERT INTO tblYearCloseBal
        (
            fCoID,
            fYear,
            fBrID,
            fDate,
            fAccountID,
            fDrCr
        )
        VALUES
        (
            pstrcoid,
            intNextYear,
            strbrid,
            MAKE_DATE(intNextYear, 1, 1),
            strRPLAccountID,
            numProfit
        );

    END IF;

    -- Separate Debit and Credit
    UPDATE tblYearCloseBal
    SET fDebit = fDrCr
    WHERE fDrCr >= 0;

    UPDATE tblYearCloseBal
    SET fCredit = ABS(fDrCr)
    WHERE fDrCr < 0;

    UPDATE tblYearCloseBal
    SET fCCID = ''
    WHERE fCCID IS NULL;

    -- Generate Serial Numbers
    WITH SerialNumbers AS
    (
        SELECT
            ctid,
            ROW_NUMBER() OVER (ORDER BY fAccountID) AS SlNo
        FROM tblYearCloseBal
    )
    UPDATE tblYearCloseBal t
    SET fSlNo = s.SlNo
    FROM SerialNumbers s
    WHERE t.ctid = s.ctid;

    -- User Information
    strUserInfo := TO_CHAR(CURRENT_TIMESTAMP, 'DD-MM-YYYY HH24:MI:SS')
                   || '-' || gstruserid;

    -- Remove Previous Opening Balances
    DELETE FROM dbo.tblFinTrans
    WHERE fCoID = pstrcoid
      AND fYear = intNextYear::VARCHAR
      AND fBrID = strbrid
      AND fDocType = 'OP';

    -- Insert Opening Balances
    INSERT INTO dbo.tblFinTrans
    (
        fCoID,
        fYear,
        fBrID,
        fDocType,
        fDocNo,
        fSlNo,
        fDate,
        fAccountID,
        fCCID,
        fDescription,
        fDebit,
        fCredit,
        fPost,
        fYearClose,
        fOrigin,
        fCUserID,
        fCUserDate
    )
    SELECT
        fCoID,
        fYear,
        fBrID,
        'OP',
        'OP',
        fSlNo,
        fDate,
        fAccountID,
        fCCID,
        'Opening Balance',
        fDebit,
        fCredit,
        true,
        false,
        'GS',
        gstruserid,
        CURRENT_TIMESTAMP
    FROM tblYearCloseBal;

    -- Update Year Closing Status
    IF strYCMT = 'C' THEN

        UPDATE dbo.tblYear
        SET
            fYearCloseStatus = stryearclosestatus,
            fYearCloseStatusID = stryearclosestatusid
        WHERE fCoID = pstrcoid
          AND fYear = stryear;

    ELSIF strYCMT = 'B' THEN

        UPDATE dbo.tblYear
        SET
            fYearCloseStatus = stryearclosestatus,
            fYearCloseStatusID = stryearclosestatusid
        WHERE fCoID = pstrcoid
          AND fYear = stryear
          AND fBrID = strbrid;

    END IF;

    -- Mark Transactions as Year Closed
    UPDATE dbo.tblFinTrans
    SET fYearClose = true
    WHERE fCoID = pstrcoid
      AND fYear = stryear
      AND fPost = true;

    RAISE NOTICE 'Year Closed';

END;
$procedure$;
