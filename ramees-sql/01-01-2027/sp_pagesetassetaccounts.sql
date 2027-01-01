-- Assets > Set Asset Accounts. Run the whole file once (safe to run again).
-- Uses the existing tables dbo.tblascoasetting (the saved rows) and dbo.tblasparam (the Parameter list, fptype 'ASCOA').
--
-- p_strmode: P  = Parameter list          G  = saved rows of the company
--            S1 = insert a row            M1 = modify a row            D1 = delete a row

BEGIN;

CREATE OR REPLACE PROCEDURE dbo.sp_pagesetassetaccounts(
    IN p_strmode character varying,
    IN p_pstrcoid character varying,
    IN p_intslno smallint DEFAULT 0,
    IN p_strtype character varying DEFAULT NULL::character varying,
    IN p_straccountid character varying DEFAULT NULL::character varying,
    IN p_strgph character varying DEFAULT NULL::character varying,
    IN p_intoriginal_slno smallint DEFAULT 0,
    IN p_stroriginal_type character varying DEFAULT NULL::character varying,
    IN p_pstruserid character varying DEFAULT NULL::character varying,
    IN p_dtpserverdate timestamp without time zone DEFAULT NULL::timestamp without time zone,
    IN p_result_cursor refcursor DEFAULT 'cur_setassetaccounts'::refcursor)
LANGUAGE plpgsql
AS $procedure$
BEGIN

    IF p_strmode = 'P' THEN
        OPEN p_result_cursor FOR
            SELECT fpid, fpname
            FROM dbo.tblasparam
            WHERE fcoid = p_pstrcoid
              AND fptype = 'ASCOA'
            ORDER BY fpositionno;
    END IF;

    IF p_strmode = 'G' THEN
        OPEN p_result_cursor FOR
            SELECT fslno, factypeid, faccountid, fgph
            FROM dbo.tblascoasetting
            WHERE fcoid = p_pstrcoid
            ORDER BY fslno;
    END IF;

    IF p_strmode = 'S1' THEN
        INSERT INTO dbo.tblascoasetting (
            fcoid, fslno, factypeid, faccountid, fgph, fcuserid, fcuserdate
        )
        VALUES (
            p_pstrcoid, p_intslno, p_strtype, p_straccountid, p_strgph,
            p_pstruserid, coalesce(p_dtpserverdate, now())
        );
    END IF;

    IF p_strmode = 'M1' THEN
        UPDATE dbo.tblascoasetting
        SET fslno      = p_intslno,
            factypeid  = p_strtype,
            faccountid = p_straccountid,
            fgph       = p_strgph,
            fmuserid   = p_pstruserid,
            fmuserdate = coalesce(p_dtpserverdate, now())
        WHERE fcoid = p_pstrcoid
          AND factypeid = p_stroriginal_type
          AND fslno = p_intoriginal_slno;
    END IF;

    IF p_strmode = 'D1' THEN
        DELETE FROM dbo.tblascoasetting
        WHERE fcoid = p_pstrcoid
          AND factypeid = p_stroriginal_type
          AND fslno = p_intoriginal_slno;
    END IF;

END;
$procedure$;

-- The menu row had no buttons ('0'), which leaves Save / Modify / Delete disabled for everyone.
-- Same set as Set Chart Of Account. Restricted users still need the rights granted to them.
UPDATE dbo.tblmenu
SET fmenubuttons = 'SMD'
WHERE fmenuid = '1203'
  AND fmenuname = 'mnuSetAssetAccounts';

COMMIT;
