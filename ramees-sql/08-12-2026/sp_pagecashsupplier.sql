-- sp_pagecashsupplier (Purchase Invoice "+" Misc. Sup. button):
-- a misc supplier is saved ONLY in dbo.tblaccountmisccs with fcs = 'S'.
-- Nothing is written to tblaccountcs (or tblcashsupplier).
-- Signature is unchanged, so no DROP is needed.

CREATE OR REPLACE PROCEDURE dbo.sp_pagecashsupplier(
	IN strmode character varying,
	IN gstrcoid character varying,
	IN strcashsupplierid character varying,
	IN strcashsuppliername character varying DEFAULT NULL::character varying,
	IN strvatno character varying DEFAULT NULL::character varying,
	IN gstruserid character varying DEFAULT NULL::character varying)
LANGUAGE 'plpgsql'
AS $BODY$
BEGIN
    IF strmode = 'S' THEN
        INSERT INTO dbo.tblaccountmisccs
            (fcoid, fmisccsaccountid, fmisccsaccountname, fmisccsvatno, fcs)
        VALUES
            (gstrcoid, strcashsupplierid, strcashsuppliername, strvatno, 'S');

    ELSIF strmode = 'M' THEN
        UPDATE dbo.tblaccountmisccs
        SET fmisccsaccountname = strcashsuppliername,
            fmisccsvatno = strvatno
        WHERE fcoid = gstrcoid
          AND fmisccsaccountid = strcashsupplierid
          AND fcs = 'S';

    ELSIF strmode = 'D' THEN
        DELETE FROM dbo.tblaccountmisccs
        WHERE fcoid = gstrcoid
          AND fmisccsaccountid = strcashsupplierid
          AND fcs = 'S';

    ELSE
        RAISE EXCEPTION 'Invalid mode: %', strmode;
    END IF;
END;
$BODY$;
ALTER PROCEDURE dbo.sp_pagecashsupplier(character varying, character varying, character varying, character varying, character varying, character varying)
    OWNER TO postgres;
