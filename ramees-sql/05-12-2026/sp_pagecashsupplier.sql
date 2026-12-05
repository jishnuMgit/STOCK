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
        INSERT INTO dbo.tblcashsupplier
            (fcoid, fcashsupplierid, fcashsuppliername, fvatno,
             fsuserid, fsuserdate)
        VALUES
            (gstrcoid, strcashsupplierid, strcashsuppliername, strvatno,
             gstruserid, now());

        -- also save in tblaccountmisccs (fcs = 'S')
        INSERT INTO dbo.tblaccountmisccs
            (fcoid, fmisccsaccountid, fmisccsaccountname, fmisccsvatno, fcs)
        VALUES
            (gstrcoid, strcashsupplierid, strcashsuppliername, strvatno, 'S');

    ELSIF strmode = 'M' THEN
        UPDATE dbo.tblcashsupplier
        SET fcashsuppliername = strcashsuppliername,
            fvatno = strvatno,
            fmuserid = gstruserid,
            fmuserdate = now()
        WHERE fcoid = gstrcoid
          AND fcashsupplierid = strcashsupplierid;

    ELSIF strmode = 'D' THEN
        DELETE FROM dbo.tblcashsupplier
        WHERE fcoid = gstrcoid
          AND fcashsupplierid = strcashsupplierid;

    ELSE
        RAISE EXCEPTION 'Invalid mode: %', strmode;
    END IF;
END;
$BODY$;
ALTER PROCEDURE dbo.sp_pagecashsupplier(character varying, character varying, character varying, character varying, character varying, character varying)
    OWNER TO postgres;