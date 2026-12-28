-- PROCEDURE: dbo.sp_pagecompany  (Company page)
--
-- Fixes "procedure dbo.sp_pagecompany(...) is not unique": three versions existed
-- (14, 17 and 18 parameters). The two old ones are dropped; the 18-parameter one stays.
-- Also:
--   * dbo.tblcompany has no fzatcafilepath column. The path lives in dbo.tblzatcafile
--     (the page saves it there through sp_pagezatcafilepath), so mode G / F reads it from
--     there and mode S / M ignore p_fzatcafilepath.
--   * mode M keeps fpiexpenseaccountgroup when none is sent (the page does not send it).

BEGIN;

DROP PROCEDURE IF EXISTS dbo.sp_pagecompany(varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, refcursor);
DROP PROCEDURE IF EXISTS dbo.sp_pagecompany(varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, bytea, bytea, bytea, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_pagecompany(
	IN p_mode character varying,
	IN p_coid character varying DEFAULT NULL::character varying,
	IN p_coname character varying DEFAULT NULL::character varying,
	IN p_coname_ar character varying DEFAULT NULL::character varying,
	IN p_coname_short character varying DEFAULT NULL::character varying,
	IN p_coname_qr character varying DEFAULT NULL::character varying,
	IN p_covatno character varying DEFAULT NULL::character varying,
	IN p_covatno_ar character varying DEFAULT NULL::character varying,
	IN p_piexpenseaccountgroup character varying DEFAULT NULL::character varying,
	IN p_bg2arap character varying DEFAULT NULL::character varying,
	IN p_ycmethod character varying DEFAULT NULL::character varying,
	IN p_fzatcafilepath character varying DEFAULT NULL::character varying,
	IN p_original_coid character varying DEFAULT NULL::character varying,
	IN p_userid character varying DEFAULT NULL::character varying,
	IN p_cologo bytea DEFAULT NULL::bytea,
	IN p_costamp bytea DEFAULT NULL::bytea,
	IN p_cosignature bytea DEFAULT NULL::bytea,
	INOUT p_cursor refcursor DEFAULT NULL::refcursor)
LANGUAGE 'plpgsql'
AS $BODY$
DECLARE
    v_bg2arap boolean;
BEGIN
    v_bg2arap := CASE p_bg2arap WHEN 'Yes' THEN true WHEN 'No' THEN false ELSE NULL END;

    -- G: list all / F: fetch one (rows returned through the cursor)
    IF p_mode IN ('G', 'F') THEN
        p_cursor := COALESCE(p_cursor, 'cur_company'::refcursor);

        OPEN p_cursor FOR
            SELECT c.fcoid, c.fconame, c.fconame_ar, c.fconame_short, c.fconame_qr,
                   c.fcovatno, c.fcovatno_ar, c.fpiexpenseaccountgroup,
                   CASE c.fbg2arap WHEN true THEN 'Yes' WHEN false THEN 'No' ELSE 'Yes/No' END AS fbg2arap,
                   c.fycmethod,
                   (SELECT z.fzatcafilepath FROM dbo.tblzatcafile z WHERE z.fcoid = c.fcoid LIMIT 1) AS fzatcafilepath,
                   c.fcostatus
            FROM dbo.tblcompany c
            WHERE p_mode = 'G' OR c.fcoid = p_coid
            ORDER BY c.fpositionno, c.fcoid;
        RETURN;
    END IF;

    -- S: insert
    IF p_mode = 'S' THEN
        INSERT INTO dbo.tblcompany (fcoid, fconame, fconame_ar, fconame_short, fconame_qr,
                                    fcovatno, fcovatno_ar, fpiexpenseaccountgroup,
                                    fbg2arap, fycmethod, fcostatus,
                                    fcologo, fcostamp, fcosignature,
                                    fcuserid, fcuserdate)
        VALUES (p_coid, p_coname, p_coname_ar, p_coname_short, p_coname_qr,
                p_covatno, p_covatno_ar, p_piexpenseaccountgroup,
                v_bg2arap, p_ycmethod, 'A',
                p_coLogo, p_costamp, p_cosignature,
                p_userid, now());
        RETURN;
    END IF;

    -- M: update
    IF p_mode = 'M' THEN
        UPDATE dbo.tblcompany
        SET fcoid = p_coid,
            fconame = p_coname,
            fconame_ar = p_coname_ar,
            fconame_short = p_coname_short,
            fconame_qr = p_coname_qr,
            fcovatno = p_covatno,
            fcovatno_ar = p_covatno_ar,
            fpiexpenseaccountgroup = COALESCE(p_piexpenseaccountgroup, fpiexpenseaccountgroup),
            fbg2arap = v_bg2arap,
            fycmethod = p_ycmethod,
            fcologo = p_coLogo,
            fcostamp = p_costamp,
            fcosignature = p_cosignature,
            fmuserid = p_userid,
            fmuserdate = now()
        WHERE fcoid = p_original_coid;
        RETURN;
    END IF;

    -- M1: cascade changed CoID to tblYear
    IF p_mode = 'M1' THEN
        UPDATE dbo.tblyear SET fcoid = p_coid WHERE fcoid = p_original_coid;
        RETURN;
    END IF;

    -- D: delete
    IF p_mode = 'D' THEN
        DELETE FROM dbo.tblcompany WHERE fcoid = p_original_coid;
        RETURN;
    END IF;
END;
$BODY$;

COMMIT;
