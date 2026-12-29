-- PROCEDURE: dbo.sp_pageyearclose(character varying, character varying, character varying, character varying, character varying, character varying)
-- Finance Year Close. Changed: a Branchwise close adds up (and marks) only the chosen branch.
-- Companywise works as before: all branches, saved under the branch passed (the Head Office).

CREATE OR REPLACE PROCEDURE dbo.sp_pageyearclose(
	IN pstrcoid character varying,
	IN stryear character varying,
	IN strbrid character varying,
	IN stryearclosestatus character varying,
	IN stryearclosestatusid character varying,
	IN gstruserid character varying)
LANGUAGE 'plpgsql'
AS $BODY$
DECLARE
    intNextYear VARCHAR(4);
    intCurrentYear INTEGER;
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
      AND (strYCMT = 'C' OR fBrID = strbrid)   -- Branchwise: only this branch
      AND (
          dbo.IsIncome(pstrcoid, fAccountID) = true
          OR dbo.IsExpense(pstrcoid, fAccountID) = true
      );

    -- Calculate Next Year
    intCurrentYear := stryear::INTEGER;
    intNextYear := (intCurrentYear + 1)::VARCHAR(4);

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
        MAKE_DATE(intNextYear::INTEGER, 1, 1),
        fAccountID,
        SUM(COALESCE(fDebit, 0) - COALESCE(fCredit, 0))
    FROM dbo.tblFinTrans
    WHERE fCoID = pstrcoid
      AND fYear = stryear
      AND (strYCMT = 'C' OR fBrID = strbrid)   -- Branchwise: only this branch
      AND (
          dbo.IsAsset(pstrcoid, fAccountID) = true
          OR dbo.IsLiability(pstrcoid, fAccountID) = true
      )
    GROUP BY fCoID, fAccountID
    HAVING SUM(COALESCE(fDebit, 0) - COALESCE(fCredit, 0)) <> 0;

    -- Get Previous Retained Profit
    SELECT COALESCE(fDrCr, 0)
    INTO numPreviousProfit
    FROM tblYearCloseBal
    WHERE fCoID = pstrcoid
      AND fYear = intNextYear
      AND fAccountID = strRPLAccountID;

    numPreviousProfit := COALESCE(numPreviousProfit, 0);

    -- Remove Existing Retained Profit Account
    DELETE FROM tblYearCloseBal
    WHERE fCoID = pstrcoid
      AND fYear = intNextYear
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
            MAKE_DATE(intNextYear::INTEGER, 1, 1),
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
      AND fYear = intNextYear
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
        fcUserID,
        fcUserDate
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
      AND (strYCMT = 'C' OR fBrID = strbrid)   -- Branchwise: only this branch
      AND fPost = true;

    RAISE NOTICE 'Year Closed';

END;
$BODY$;
