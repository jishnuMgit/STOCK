-- fdoctypeno standardisation (17-12-2026): Purchase Invoice expense lines (tblfintrans, tblarap)
-- Built from the LIVE definition supplied 17-12-2026.
-- Before: fdoctypeno = p_intdocno::text (only the trailing digits of the document no.).
-- Now: the value is built ONCE, on the frontend (utils/docTypeNo.ts getDocTypeNo -> "PI/JD-26000006"),
-- passed unchanged by the backend as p_strdoctypeno and stored here.
-- New last parameter => new signature: the old one is dropped first.

DROP PROCEDURE IF EXISTS dbo.sp_pagepiexp(character varying, character varying, smallint, character varying, character varying, character varying, integer, timestamp without time zone, smallint, character varying, character varying, character varying, numeric, numeric, numeric, character varying, smallint, character varying);

CREATE OR REPLACE PROCEDURE dbo.sp_pagepiexp(
	IN p_strmode character varying,
	IN p_gstrcoid character varying,
	IN p_gintyear smallint,
	IN p_strbrid character varying,
	IN p_strdoctype character varying,
	IN p_strdocno character varying,
	IN p_intdocno integer DEFAULT 0,
	IN p_dtpdate timestamp without time zone DEFAULT NULL::timestamp without time zone,
	IN p_intslno smallint DEFAULT 0,
	IN p_straccountid character varying DEFAULT NULL::character varying,
	IN p_strccid character varying DEFAULT NULL::character varying,
	IN p_strcurrency character varying DEFAULT NULL::character varying,
	IN p_numcurrencyrate numeric DEFAULT 0,
	IN p_numcreditfc numeric DEFAULT 0,
	IN p_numcredit numeric DEFAULT 0,
	IN p_strdescription character varying DEFAULT NULL::character varying,
	IN p_original_fslno smallint DEFAULT 0,
	IN p_gstruserid character varying DEFAULT NULL::character varying,
	IN p_strdoctypeno character varying DEFAULT NULL::character varying)
LANGUAGE 'plpgsql'
AS $BODY$
DECLARE
    v_strccid VARCHAR(8);
BEGIN

    -- isnullorempty returns boolean: cast before comparing
    IF COALESCE(dbo.isnullorempty(p_strccid)::int, 1) = 0 THEN
        v_strccid := p_strccid;
    ELSE
        v_strccid := '';
    END IF;

    -- Modes G / GP removed: a PROCEDURE cannot return rows.
    -- The backend reads tblfintrans directly (GET /purchase-invoice/expense).

    IF p_strmode = 'S' THEN

        IF NULLIF(TRIM(p_strdoctypeno), '') IS NULL THEN
            RAISE EXCEPTION 'sp_pagepiexp: p_strdoctypeno is required for mode S';
        END IF;

        -- Column changes vs the SQL Server version:
        --   fintdocno      -> fdoctypeno   (varchar)
        --   fuserid        -> fcuserid
        --   fuserdate      -> fcuserdate
        --   fdebitfc, fcreditfc, fcurrency, fcurrencyrate -> not in tblfintrans
        --   fpost, fyearclose are boolean -> false instead of 0
        INSERT INTO dbo.tblfintrans (
            fcoid,
            fyear,
            fbrid,
            fdoctype,
            fdocno,
            fdoctypeno,
            fdate,
            fslno,
            faccountid,
            fccid,
            fdebit,
            fcredit,
            fpost,
            fyearclose,
            fdescription,
            forigin,
            fcuserid,
            fcuserdate
        )
        VALUES (
            p_gstrcoid,
            p_gintyear::text,
            p_strbrid,
            p_strdoctype,
            p_strdocno,
            NULLIF(TRIM(p_strdoctypeno), ''),
            p_dtpdate,
            p_intslno,
            p_straccountid,
            v_strccid,
            0,
            COALESCE(p_numcredit, 0),
            false,
            false,
            p_strdescription,
            'GS',
            p_gstruserid,
            CURRENT_TIMESTAMP
        );

        -- isap: same boolean/integer issue
        IF COALESCE(dbo.isap(p_gstrcoid, p_straccountid)::int, 0) = 1 THEN

            INSERT INTO dbo.tblarap (
                fcoid,
                fyear,
                fbrid,
                fdoctype,
                fdocno,
                fdoctypeno,
                fdate,
                fdescription,
                fslno,
                faccountid,
                fdebit,
                fcredit,
                fdocamt,
                fpost,
                fstatus,
                fcuserid,
                fcuserdate
            )
            VALUES (
                p_gstrcoid,
                p_gintyear::text,
                p_strbrid,
                p_strdoctype,
                p_strdocno,
                NULLIF(TRIM(p_strdoctypeno), ''),
                p_dtpdate,
                p_strdescription,
                p_intslno,
                p_straccountid,
                0,
                COALESCE(p_numcredit, 0),
                COALESCE(p_numcredit, 0),
                false,
                'N',
                p_gstruserid,
                CURRENT_TIMESTAMP
            );

        END IF;

    ELSIF p_strmode = 'D1' THEN

        -- fyear is varchar in the tables, p_gintyear is smallint: compare as text
        DELETE FROM dbo.tblfintrans
        WHERE fcoid = p_gstrcoid
          AND fyear::text = p_gintyear::text
          AND fbrid = p_strbrid
          AND fdoctype = p_strdoctype
          AND fdocno = p_strdocno
          AND fslno > 0;

        DELETE FROM dbo.tblarap
        WHERE fcoid = p_gstrcoid
          AND fyear::text = p_gintyear::text
          AND fbrid = p_strbrid
          AND fdoctype = p_strdoctype
          AND fdocno = p_strdocno
          AND fslno > 0;

    END IF;

END;
$BODY$;
ALTER PROCEDURE dbo.sp_pagepiexp(character varying, character varying, smallint, character varying, character varying, character varying, integer, timestamp without time zone, smallint, character varying, character varying, character varying, numeric, numeric, numeric, character varying, smallint, character varying, character varying)
    OWNER TO postgres;
