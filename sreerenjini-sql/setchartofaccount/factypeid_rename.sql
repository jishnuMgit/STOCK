-- Run this once, AFTER tblcoasetting.ftype was renamed to factypeid and after the SETCOA rows are in tblfinparam.
-- 1. dbo.filllookupsetcoafinparam (new): the Parameter list of Set Chart Of Account, from dbo.tblfinparam (fptype 'SETCOA').
--    dbo.fillfinsetup is left as it is.
-- 2. Every function below read the old column tblcoasetting.ftype: only that column name is changed to factypeid.

CREATE OR REPLACE FUNCTION dbo.filllookupsetcoafinparam(p_pstrcoid character varying)
 RETURNS TABLE(fpid character varying, fpname character varying)
 LANGUAGE plpgsql
AS $function$
BEGIN

    RETURN QUERY
        SELECT
            t.fpid,
            t.fpname
        FROM dbo.tblfinparam t
        WHERE t.fcoid = p_pstrcoid
          AND t.fptype = 'SETCOA'
        ORDER BY t.fpositionno;

END;
$function$;


CREATE OR REPLACE PROCEDURE dbo.sp_pagesetchartofaccount(IN p_strmode character varying, IN p_pstrcoid character varying, IN p_intslno smallint DEFAULT 0, IN p_strtype character varying DEFAULT NULL::character varying, IN p_straccountid character varying DEFAULT NULL::character varying, IN p_strgph character varying DEFAULT NULL::character varying, IN p_intoriginal_slno smallint DEFAULT 0, IN p_stroriginal_type character varying DEFAULT NULL::character varying, IN p_pstruserid character varying DEFAULT NULL::character varying, IN p_dtpserverdate timestamp without time zone DEFAULT NULL::timestamp without time zone, IN p_result_cursor refcursor DEFAULT 'cur_setchartofaccount'::refcursor)
 LANGUAGE plpgsql
AS $procedure$
BEGIN

    IF p_strmode = 'G' THEN
        OPEN p_result_cursor FOR
            SELECT fslno, factypeid, fgaccountid, fgph
            FROM dbo.tblcoasetting
            WHERE fcoid = p_pstrcoid
            ORDER BY fslno;
    END IF;

    IF p_strmode = 'S1' THEN
        INSERT INTO dbo.tblcoasetting (
            fcoid, fslno, factypeid, fgaccountid, fgph, fcuserid, fcuserdate
        )
        VALUES (
            p_pstrcoid, p_intslno, p_strtype, p_straccountid, p_strgph,
            p_pstruserid, coalesce(p_dtpserverdate, now())
        );
    END IF;

    IF p_strmode = 'M1' THEN
        UPDATE dbo.tblcoasetting
        SET fslno       = p_intslno,
            factypeid       = p_strtype,
            fgaccountid = p_straccountid,
            fgph        = p_strgph,
            fmuserid    = p_pstruserid,
            fmuserdate  = coalesce(p_dtpserverdate, now())
        WHERE fcoid = p_pstrcoid
          AND factypeid = p_stroriginal_type
          AND fslno = p_intoriginal_slno;
    END IF;

    IF p_strmode = 'D1' THEN
        DELETE FROM dbo.tblcoasetting
        WHERE fcoid = p_pstrcoid
          AND factypeid = p_stroriginal_type
          AND fslno = p_intoriginal_slno;
    END IF;

END;
$procedure$;


CREATE OR REPLACE FUNCTION dbo.fillparentaccountpayables()
 RETURNS TABLE(faccountid character varying, faccountname character varying)
 LANGUAGE plpgsql
AS $function$
BEGIN
    RETURN QUERY
    SELECT
        a.faccountid,
        a.faccountname
    FROM dbo.tblaccount a
    INNER JOIN dbo.tblcoasetting c
        ON a.faccountid = c.fgaccountid
    WHERE c.fgph = 'P'
      AND c.factypeid = 'A/P'
    ORDER BY a.faccountid ASC;
END;
$function$;


CREATE OR REPLACE FUNCTION dbo.fillparentaccountreceivables()
 RETURNS TABLE(faccountid character varying, faccountname character varying)
 LANGUAGE plpgsql
AS $function$
BEGIN
    RETURN QUERY
    SELECT 
        a.faccountid,
        a.faccountname
    FROM dbo.tblaccount a
    LEFT JOIN dbo.tblcoasetting c
        ON a.faccountid = c.fgaccountid
    WHERE c.fgph = 'P'
      AND c.factypeid = 'A/R';
END;
$function$;


CREATE OR REPLACE FUNCTION dbo.fillparentaccountreceivablesid(p_coid character varying)
 RETURNS TABLE(faccountid character varying, faccountname character varying)
 LANGUAGE plpgsql
AS $function$
BEGIN
    RETURN QUERY
    SELECT
        a.faccountid,
        a.faccountname
    FROM dbo.tblaccount a
    LEFT JOIN dbo.tblcoasetting c
        ON a.faccountid = c.fgaccountid
    WHERE a.fcoid = p_coid
      AND c.fgph = 'P'
      AND c.factypeid = 'A/R'
    ORDER BY a.faccountid;
END;
$function$;


CREATE OR REPLACE FUNCTION dbo.fillparentaccountreceivablesname(p_coid character varying)
 RETURNS TABLE(faccountid character varying, faccountname character varying)
 LANGUAGE plpgsql
AS $function$
BEGIN
    RETURN QUERY
    SELECT
        a.faccountid,
        a.faccountname
    FROM dbo.tblaccount a
    LEFT JOIN dbo.tblcoasetting c
        ON a.faccountid = c.fgaccountid
    WHERE a.fcoid = p_coid
      AND c.fgph = 'P'
      AND c.factypeid = 'A/R'
    ORDER BY a.faccountname;
END;
$function$;


CREATE OR REPLACE FUNCTION dbo.fillpurchaseexpensegroup()
 RETURNS TABLE(faccountid character varying, faccountname character varying)
 LANGUAGE plpgsql
AS $function$
BEGIN
    RETURN QUERY
    SELECT 
	distinct
        a.faccountid,
        a.faccountname
    FROM dbo.tblaccount a
    LEFT JOIN dbo.tblcoasetting c
        ON a.faccountid = c.fgaccountid
    WHERE c.factypeid = 'P/E';
END;
$function$;


CREATE OR REPLACE FUNCTION dbo.getpurchaseexpensegroup(p_pstrcoid character varying)
 RETURNS TABLE(fpiexpenseaccountgroup character varying)
 LANGUAGE plpgsql
AS $function$
begin
    return query
    SELECT 
	distinct
        a.faccountid
        
    FROM dbo.tblaccount a
    LEFT JOIN dbo.tblcoasetting c
        ON a.faccountid = c.fgaccountid
    WHERE c.fgph = 'G'
      AND c.factypeid = 'P/E';
end;
$function$;


CREATE OR REPLACE FUNCTION dbo.isapgroup(p_pstrcoid character varying, p_straccountid character varying)
 RETURNS boolean
 LANGUAGE plpgsql
AS $function$
DECLARE
    v_accountgroupid varchar(12);
    v_temp varchar(12);
BEGIN

    SELECT a.faccountgroupid
    INTO v_accountgroupid
    FROM dbo.tblaccount a
    WHERE a.fcoid = p_pstrcoid
      AND a.faccountid = p_straccountid;

    SELECT f.fgaccountid
    INTO v_temp
    FROM dbo.tblcoasetting f
    WHERE f.fcoid = p_pstrcoid
      AND f.fgaccountid = v_accountgroupid
      AND f.factypeid = 'A/P'
      AND f.fgph IN ('G', 'P')
    LIMIT 1;

    IF v_temp IS NOT NULL THEN
        RETURN true;
    END IF;

    RETURN false;

END;
$function$;


CREATE OR REPLACE FUNCTION dbo.isargroup(p_pstrcoid character varying, p_straccountid character varying)
 RETURNS boolean
 LANGUAGE plpgsql
AS $function$
declare
    v_accountgroupid varchar(12);
    v_result boolean := false;
begin
    select a.faccountgroupid
    into v_accountgroupid
    from dbo.tblaccount a
    where a.fcoid = p_pstrcoid
      and a.faccountid = p_straccountid;

    if exists (
        select 1
        from dbo.tblcoasetting f
        where f.fcoid = p_pstrcoid
          and f.fgaccountid = v_accountgroupid
          and f.factypeid = 'A/R'
          and f.fgph in ('G', 'P')
    ) then
        v_result := true;
    end if;

    return v_result;
end;
$function$;
