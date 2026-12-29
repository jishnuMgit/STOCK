-- User Audit (shared by every screen). Changed: GL. Beginning Balance is stored with Document No. 'BG', not 'BG/BG'.
-- Every other document is stored as before (type/number). Safe to run again.

CREATE OR REPLACE PROCEDURE dbo.sp_useraudit(IN p_strcoid character varying DEFAULT NULL::character varying, IN p_stryear character varying DEFAULT NULL::character varying, IN p_strbrid character varying DEFAULT NULL::character varying, IN p_strdoctype character varying DEFAULT NULL::character varying, IN p_strdocno character varying DEFAULT NULL::character varying, IN p_strscreenname character varying DEFAULT NULL::character varying, IN p_straction character varying DEFAULT NULL::character varying, IN p_strnote character varying DEFAULT NULL::character varying, IN p_struserid character varying DEFAULT NULL::character varying)
 LANGUAGE plpgsql
AS $procedure$
BEGIN

    INSERT INTO dbo.tbluseraudit
    (
        fcoid,
        fyear,
        fbrid,
        fdoctype,
        fdoctypeno,
        fscreenname,
        faction,
        fnote,
        fcuserid,
        fcuserdate
    )
    VALUES
    (
        p_strcoid,
        p_stryear,
        p_strbrid,
        p_strdoctype,
        CASE
            WHEN COALESCE(p_strdocno, '') = '' THEN NULL
            WHEN p_strdoctype = 'BG' AND p_strdocno = 'BG' THEN 'BG'   -- GL. Beginning Balance: just BG, not BG/BG
            WHEN COALESCE(p_strdoctype, '') = '' THEN p_strdocno
            ELSE p_strdoctype || '/' || p_strdocno
        END,
        p_strscreenname,
        p_straction,
        p_strnote,
        p_struserid,
        CURRENT_TIMESTAMP
    );

END;
$procedure$;
