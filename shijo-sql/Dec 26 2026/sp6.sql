DROP PROCEDURE IF EXISTS dbo.sp_rptcsbeginningbalancelist(character varying, character varying, character varying, character varying, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_rptcsbeginningbalancelist(
	IN p_pstrcoid character varying,
	IN p_rdgcs character varying,
	IN p_strfromid character varying DEFAULT ''::character varying,
	IN p_strtoid character varying DEFAULT ''::character varying,
	INOUT p_result_cursor refcursor DEFAULT 'csbegbal_list_cursor'::refcursor)
LANGUAGE 'plpgsql'
AS $BODY$
BEGIN
    OPEN p_result_cursor FOR
        WITH line AS (
            SELECT
                a.fcsaccountid,
                coalesce(trim(a.fdivid), '') AS fdivid,
                coalesce(a.fcredit, 0) - coalesce(a.fdebit, 0) AS famount
            FROM dbo.tblarap a
            WHERE a.fcoid = p_pstrcoid
              AND a.fdoctype = 'BG'
            UNION ALL
            -- every division of a customer, also one with nothing in it
            SELECT d.fcustomerid, coalesce(trim(d.fdivid), ''), 0
            FROM dbo.tblcustdivision d
            WHERE d.fcoid = p_pstrcoid
        )
        SELECT
            c.fcsaccountid,
            coalesce(c.fcsaccountname, '') AS fcsaccountname,
            coalesce(l.fdivid, '') AS fdivid,
            coalesce(sum(l.famount), 0) AS fbalance
        FROM dbo.tblaccountcs c
        LEFT JOIN line l
          ON l.fcsaccountid = c.fcsaccountid
        WHERE c.fcoid = p_pstrcoid
          AND c.fcs = p_rdgcs
          AND (coalesce(p_strfromid, '') = ''
               OR c.fcsaccountid BETWEEN least(p_strfromid, p_strtoid) AND greatest(p_strfromid, p_strtoid))
        GROUP BY c.fcsaccountid, c.fcsaccountname, coalesce(l.fdivid, '')
        ORDER BY c.fcsaccountid, coalesce(l.fdivid, '');
END;
$BODY$;
ALTER PROCEDURE dbo.sp_rptcsbeginningbalancelist(character varying, character varying, character varying, character varying, refcursor)
    OWNER TO postgres;

