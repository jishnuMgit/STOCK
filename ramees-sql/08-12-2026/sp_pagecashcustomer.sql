-- sp_pagecashcustomer (Sales Invoice "+" Misc. Cust. button):
-- a misc customer is saved ONLY in dbo.tblaccountmisccs with fcs = 'C'.
-- Nothing is written to tblaccountcs (or tblcashcustomer) any more.
-- Signature is unchanged, so no DROP is needed.

CREATE OR REPLACE PROCEDURE dbo.sp_pagecashcustomer(
	IN strmode character varying,
	IN gstrcoid character varying,
	IN strcashcustomerid character varying,
	IN strcashcustomername character varying DEFAULT NULL::character varying,
	IN strvatno character varying DEFAULT NULL::character varying,
	IN gstruserid character varying DEFAULT NULL::character varying)
LANGUAGE 'plpgsql'
AS $BODY$
BEGIN
    IF strmode = 'S' THEN
        INSERT INTO dbo.tblaccountmisccs
            (fcoid, fmisccsaccountid, fmisccsaccountname, fmisccsvatno, fcs)
        VALUES
            (gstrcoid, strcashcustomerid, strcashcustomername, strvatno, 'C');

    ELSIF strmode = 'M' THEN
        UPDATE dbo.tblaccountmisccs
        SET fmisccsaccountname = strcashcustomername,
            fmisccsvatno = strvatno
        WHERE fcoid = gstrcoid
          AND fmisccsaccountid = strcashcustomerid
          AND fcs = 'C';

    ELSIF strmode = 'D' THEN
        DELETE FROM dbo.tblaccountmisccs
        WHERE fcoid = gstrcoid
          AND fmisccsaccountid = strcashcustomerid
          AND fcs = 'C';

    ELSE
        RAISE EXCEPTION 'Invalid mode: %', strmode;
    END IF;
END;
$BODY$;
ALTER PROCEDURE dbo.sp_pagecashcustomer(character varying, character varying, character varying, character varying, character varying, character varying)
    OWNER TO postgres;
