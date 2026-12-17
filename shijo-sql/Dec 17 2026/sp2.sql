
CREATE OR REPLACE FUNCTION dbo.getmiscaccountid(p_coid character varying)
    RETURNS character varying
    LANGUAGE sql
    STABLE
AS $BODY$
    SELECT 'M' || lpad(
        (coalesce(max(substr(fmisccsaccountid, 2)::int), 0) + 1)::text,
        5,
        '0'
    )
    FROM dbo.tblaccountmisccs
    WHERE fcoid = p_coid
      AND fmisccsaccountid ~ '^M[0-9]{5}$';
$BODY$;

-- 2. the two existing next-id functions (same signature) now share it
CREATE OR REPLACE FUNCTION dbo.getcashcustomerid(p_coid character varying)
    RETURNS character varying
    LANGUAGE sql
    STABLE
AS $BODY$
    SELECT dbo.getmiscaccountid(p_coid);
$BODY$;

CREATE OR REPLACE FUNCTION dbo.getcashsupplierid(p_coid character varying)
    RETURNS character varying
    LANGUAGE sql
    STABLE
AS $BODY$
    SELECT dbo.getmiscaccountid(p_coid);
$BODY$;


CREATE OR REPLACE PROCEDURE dbo.sp_pagecashcustomer(
	IN strmode character varying,
	IN gstrcoid character varying,
	IN strcashcustomerid character varying,
	IN strcashcustomername character varying DEFAULT NULL::character varying,
	IN strvatno character varying DEFAULT NULL::character varying,
	IN gstruserid character varying DEFAULT NULL::character varying)
LANGUAGE 'plpgsql'
AS $BODY$
DECLARE
    v_id varchar(12) := strcashcustomerid;
BEGIN
    IF strmode = 'S' THEN
        PERFORM pg_advisory_xact_lock(hashtext('misc-account-id:' || gstrcoid));

        IF EXISTS (SELECT 1 FROM dbo.tblaccountmisccs
                    WHERE fcoid = gstrcoid AND fmisccsaccountid = v_id) THEN
            v_id := dbo.getmiscaccountid(gstrcoid);
        END IF;

        INSERT INTO dbo.tblaccountmisccs
            (fcoid, fmisccsaccountid, fmisccsaccountname, fmisccsvatno, fcs)
        VALUES
            (gstrcoid, v_id, strcashcustomername, strvatno, 'C');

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

CREATE OR REPLACE PROCEDURE dbo.sp_pagecashsupplier(
	IN strmode character varying,
	IN gstrcoid character varying,
	IN strcashsupplierid character varying,
	IN strcashsuppliername character varying DEFAULT NULL::character varying,
	IN strvatno character varying DEFAULT NULL::character varying,
	IN gstruserid character varying DEFAULT NULL::character varying)
LANGUAGE 'plpgsql'
AS $BODY$
DECLARE
    v_id varchar(12) := strcashsupplierid;
BEGIN
    IF strmode = 'S' THEN
        PERFORM pg_advisory_xact_lock(hashtext('misc-account-id:' || gstrcoid));

        IF EXISTS (SELECT 1 FROM dbo.tblaccountmisccs
                    WHERE fcoid = gstrcoid AND fmisccsaccountid = v_id) THEN
            v_id := dbo.getmiscaccountid(gstrcoid);
        END IF;

        INSERT INTO dbo.tblaccountmisccs
            (fcoid, fmisccsaccountid, fmisccsaccountname, fmisccsvatno, fcs)
        VALUES
            (gstrcoid, v_id, strcashsuppliername, strvatno, 'S');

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