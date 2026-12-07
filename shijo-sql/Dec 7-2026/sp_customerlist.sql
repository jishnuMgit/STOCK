-- PROCEDURE: dbo.sp_rptcustomerlist(character varying, character varying, character varying, character varying, refcursor)

-- DROP PROCEDURE IF EXISTS dbo.sp_rptcustomerlist(character varying, character varying, character varying, character varying, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_rptcustomerlist(
	IN p_strmode character varying,
	IN p_pstruserid character varying,
	IN p_pstrcoid character varying DEFAULT NULL::character varying,
	IN p_straccountid character varying DEFAULT NULL::character varying,
	INOUT p_result refcursor DEFAULT 'rptcustomerlist_cursor'::refcursor)
LANGUAGE 'plpgsql'
AS $BODY$
DECLARE
    v_mode text := upper(trim(p_strmode));
BEGIN
    IF v_mode = 'D' THEN
        DELETE FROM dbo.tblrptaccount
        WHERE fuserid = p_pstruserid;

    ELSIF v_mode = 'I' THEN
        INSERT INTO dbo.tblrptaccount
            (fuserid, faccountid, faccountname, faccountlevel,
             faddress, fcontact, fphone, fcreditlimit, fcreditdays, fvatno)
        SELECT
            p_pstruserid,
            a.faccountid,
            a.faccountname,
            a.faccountlevel,
            NULLIF(concat_ws(' , ', b.fbuildingno, b.fstreetname), ''),
            b.fcontact,
            b.fphone,
            COALESCE(b.fcreditlimit, 0),
            COALESCE(b.fcreditdays, 0),
            b.fvatno
        FROM dbo.tblaccount a
        LEFT JOIN dbo.tblaccountcs b
               ON b.fcoid        = a.fcoid
              AND b.fcsaccountid = a.faccountid
        WHERE a.fcoid      = p_pstrcoid
          AND a.faccountid = p_straccountid;

    ELSIF v_mode = 'G' THEN
        OPEN p_result FOR
            SELECT
                faccountid,
                CASE WHEN faccountlevel = 4
                     THEN '     ' || faccountname
                     ELSE faccountname END AS faccountname,
                faddress,
                fcontact,
                fphone,
                fcreditlimit,
                fcreditdays,
                faccountlevel,
                fvatno
            FROM dbo.tblrptaccount
            WHERE fuserid = p_pstruserid
            ORDER BY faccountid;

    ELSIF v_mode = 'S' THEN
        -- Customers: selected columns
        OPEN p_result FOR
            SELECT
                a.fcsaccountid          AS "CustomerID",
                a.fcsaccountname        AS "Customer Name",
                a.fcsaccountname_leagal AS "Legal Name",
                a.fgaccountid           AS "GL AccountID",
                a.fvatno                AS "VATNo",
                a.fcreditlimit          AS "Credit Limit",
                a.fcreditdays           AS "Credit Days"
            FROM dbo.tblaccountcs a
            WHERE a.fcoid = p_pstrcoid
              AND a.fcs   = 'C'
            ORDER BY a.fcsaccountid;

    ELSIF v_mode = 'A' THEN
        -- Customers: all data + country names (fpassword intentionally excluded)
        OPEN p_result FOR
            SELECT
                a.fcoid, a.fcsaccountid, a.fcsaccountname, a.fcs, a.fcsdet,
                a.fcsaccountname_leagal, a.fcsaccountname_short, a.fcstype,
                a.fgaccountid, a.fbussinesstype, a.fbuildingno, a.fstreetname,
                a.fdistrict, a.fcity,
                a.fcountryid,
                c.fcountryname,
                c.fcountryname_a,
                a.fpostalcode, a.fadditionalno,
                a.fcrno, a.fvatno, a.faccountname_ar, a.fleagalaccountname_ar,
                a.fbuildingno_ar, a.fstreetname_ar, a.fdistrict_ar, a.fcity_ar,
                a.fcountryid_ar, a.fpostalcode_ar, a.fadditionalno_ar, a.fcrno_ar,
                a.fvatno_ar, a.fcontact, a.fphone, a.femail, a.fhavedivision,
                a.fbrid, a.fcreditlimit, a.fcreditdays, a.fstatus, a.fstatusreason,
                a.ftitle, a.fintercompany, a.fexcludefromageing, a.fctacardtype,
                a.fctacardno, a.fshortctacardno, a.fctaexpiry, a.fcuserid,
                a.fcuserdate, a.fmuserid, a.fmuserdate, a.fstaffid,
                a.fallowclientlogin, a.fmisc
            FROM dbo.tblaccountcs a
            LEFT JOIN dbo.tblcustsupcountry c
                   ON c.fcoid      = a.fcoid
                  AND c.fcountryid = a.fcountryid
            WHERE a.fcoid = p_pstrcoid
              AND a.fcs   = 'C'
            ORDER BY a.fcsaccountid;

    ELSE
        RAISE EXCEPTION 'invalid mode: %', p_strmode;
    END IF;
END;
$BODY$;
ALTER PROCEDURE dbo.sp_rptcustomerlist(character varying, character varying, character varying, character varying, refcursor)
    OWNER TO postgres;

