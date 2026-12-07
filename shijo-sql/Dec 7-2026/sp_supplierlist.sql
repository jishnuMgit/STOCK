-- PROCEDURE: dbo.sp_rptsupplierlist(character varying, character varying, character varying, character varying, refcursor)

-- DROP PROCEDURE IF EXISTS dbo.sp_rptsupplierlist(character varying, character varying, character varying, character varying, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_rptsupplierlist(
	IN p_strmode character varying,
	IN p_pstruserid character varying,
	IN p_pstrcoid character varying DEFAULT NULL::character varying,
	IN p_straccountid character varying DEFAULT NULL::character varying,
	INOUT p_result refcursor DEFAULT 'rptsupplierlist_cursor'::refcursor)
LANGUAGE 'plpgsql'
AS $BODY$
DECLARE
    v_mode text := upper(trim(p_strmode));
BEGIN
    IF v_mode = 'S' THEN
        -- Suppliers: selected columns (Format 1)
        OPEN p_result FOR
            SELECT
                a.fcsaccountid          AS "SupplierID",
                a.fcsaccountname        AS "Supplier Name",
                a.fcsaccountname_leagal AS "Legal Name",
                a.fgaccountid           AS "GL AccountID",
                a.fvatno                AS "VATNo",
                a.fcreditlimit          AS "Credit Limit",
                a.fcreditdays           AS "Credit Days"
            FROM dbo.tblaccountcs a
            WHERE a.fcoid = p_pstrcoid
              AND a.fcs   = 'S'
            ORDER BY a.fcsaccountid;

    ELSIF v_mode = 'A' THEN
        -- Suppliers: all data + country names (Format 2; fpassword is not returned)
        OPEN p_result FOR
            SELECT
                a.fcsaccountid, a.fcsaccountname,
                a.fcsaccountname_leagal, a.fcsaccountname_short,
                a.fgaccountid, a.fbussinesstype, a.fbuildingno, a.fstreetname,
                a.fdistrict, a.fcity,
                c.fcountryname,
                c.fcountryname_a,
                a.fpostalcode, a.fadditionalno,
                a.fcrno, a.fvatno, a.faccountname_ar, a.fleagalaccountname_ar,
                a.fbuildingno_ar, a.fstreetname_ar, a.fdistrict_ar, a.fcity_ar,
                a.fpostalcode_ar, a.fadditionalno_ar, a.fcrno_ar,
                a.fvatno_ar, a.fcontact, a.fphone, a.femail, a.fhavedivision,
                a.fbrid, a.fcreditlimit, a.fcreditdays, a.fstatus, a.fstatusreason,
                a.ftitle, a.fintercompany, a.fexcludefromageing, a.fctacardtype,
                a.fctacardno, a.fshortctacardno, a.fctaexpiry, a.fstaffid,
                a.fmisc
            FROM dbo.tblaccountcs a
            LEFT JOIN dbo.tblcustsupcountry c
                   ON c.fcoid      = a.fcoid
                  AND c.fcountryid = a.fcountryid
            WHERE a.fcoid = p_pstrcoid
              AND a.fcs   = 'S'
            ORDER BY a.fcsaccountid;

    ELSE
        RAISE EXCEPTION 'invalid mode: %', p_strmode;
    END IF;
END;
$BODY$;
ALTER PROCEDURE dbo.sp_rptsupplierlist(character varying, character varying, character varying, character varying, refcursor)
    OWNER TO postgres;

