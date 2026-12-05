-- Sales Invoice: Misc. (cash) customer
-- Mirrors tblcashsupplier / sp_pagecashsupplier / getcashsupplierid, with fcs = 'C' in tblaccountmisccs.

-- 1. table
CREATE TABLE IF NOT EXISTS dbo.tblcashcustomer (
    fcoid             character varying NOT NULL,
    fcashcustomerid   character varying NOT NULL,
    fcashcustomername character varying,
    fvatno            character varying,
    fsuserid          character varying,
    fsuserdate        timestamp without time zone,
    fmuserid          character varying,
    fmuserdate        timestamp without time zone,
    CONSTRAINT pk_tblcashcustomer PRIMARY KEY (fcoid, fcashcustomerid)
);

-- 2. next id
-- tblaccountmisccs has ONE key (fcoid, fmisccsaccountid) for suppliers and customers,
-- so the next id looks at both tblcashcustomer and everything already in tblaccountmisccs.
CREATE OR REPLACE FUNCTION dbo.getcashcustomerid(p_coid character varying)
    RETURNS character varying
    LANGUAGE sql
    STABLE
AS $BODY$
    SELECT lpad(
        (coalesce(max(id::int), 0) + 1)::text,
        4,
        '0'
    )
    FROM (
        SELECT fcashcustomerid AS id FROM dbo.tblcashcustomer
         WHERE fcoid = p_coid AND fcashcustomerid ~ '^[0-9]+$'
        UNION ALL
        SELECT fmisccsaccountid FROM dbo.tblaccountmisccs
         WHERE fcoid = p_coid AND fmisccsaccountid ~ '^[0-9]+$'
    ) x;
$BODY$;

-- 3. account the invoice posts to when a misc customer is used (branch setting)
CREATE OR REPLACE FUNCTION dbo.getcashsalesaccountid(
    p_strcoid character varying, p_strbrid character varying)
    RETURNS character varying
    LANGUAGE plpgsql
AS $function$
DECLARE
    v_strresult VARCHAR(12);
BEGIN
    SELECT fcashcustomeraccountid
    INTO v_strresult
    FROM dbo.tblstockposting
    WHERE fcoid = p_strcoid
      AND fbrid = p_strbrid
    LIMIT 1;

    RETURN v_strresult;
END;
$function$;

-- 4. save / modify / delete
CREATE OR REPLACE PROCEDURE dbo.sp_pagecashcustomer(
    IN strmode character varying,
    IN gstrcoid character varying,
    IN strcashcustomerid character varying,
    IN strcashcustomername character varying DEFAULT NULL::character varying,
    IN strvatno character varying DEFAULT NULL::character varying,
    IN gstruserid character varying DEFAULT NULL::character varying)
LANGUAGE plpgsql
AS $procedure$
BEGIN
    IF strmode = 'S' THEN
        INSERT INTO dbo.tblcashcustomer
            (fcoid, fcashcustomerid, fcashcustomername, fvatno,
             fsuserid, fsuserdate)
        VALUES
            (gstrcoid, strcashcustomerid, strcashcustomername, strvatno,
             gstruserid, now());

        -- also save in tblaccountmisccs (fcs = 'C')
        INSERT INTO dbo.tblaccountmisccs
            (fcoid, fmisccsaccountid, fmisccsaccountname, fmisccsvatno, fcs)
        VALUES
            (gstrcoid, strcashcustomerid, strcashcustomername, strvatno, 'C');

    ELSIF strmode = 'M' THEN
        UPDATE dbo.tblcashcustomer
        SET fcashcustomername = strcashcustomername,
            fvatno = strvatno,
            fmuserid = gstruserid,
            fmuserdate = now()
        WHERE fcoid = gstrcoid
          AND fcashcustomerid = strcashcustomerid;

    ELSIF strmode = 'D' THEN
        DELETE FROM dbo.tblcashcustomer
        WHERE fcoid = gstrcoid
          AND fcashcustomerid = strcashcustomerid;

    ELSE
        RAISE EXCEPTION 'Invalid mode: %', strmode;
    END IF;
END;
$procedure$;

ALTER PROCEDURE dbo.sp_pagecashcustomer(character varying, character varying, character varying, character varying, character varying, character varying)
    OWNER TO postgres;
