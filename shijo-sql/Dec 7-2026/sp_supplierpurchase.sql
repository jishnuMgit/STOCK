-- PROCEDURE: dbo.sp_rptsupplierpurchase(character varying, boolean, character varying, boolean, character varying, date, date, refcursor)

 DROP PROCEDURE IF EXISTS dbo.sp_rptsupplierpurchase(character varying, boolean, character varying, boolean, character varying, date, date, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_rptsupplierpurchase(
	IN p_pstrcoid character varying,
	IN p_rdgbranch boolean,
	IN p_strbrid character varying,
	IN p_rdgsupplier boolean,
	IN p_strsupplierid character varying,
	IN p_dtpfromdate date,
	IN p_dtptodate date,
	INOUT p_result_cursor refcursor)
LANGUAGE 'plpgsql'
AS $BODY$
BEGIN
	OPEN p_result_cursor FOR
		WITH docs AS (
			-- one row per document: its lines are added up
			SELECT a.fyear,
			       a.fbrid,
			       a.fdoctype,
			       a.fdocno,
			       MAX(a.fdoctypeno)                               AS fdoctypeno,
			       MIN(a.fdate)::date                              AS fdate,
			       MIN(a.fcsaccountid)                             AS fcsaccountid,
			       MAX(a.fnetdocamt)                               AS fnetdocamt,
			       SUM(CASE WHEN COALESCE(a.fsup_totalprice, 0) <> 0
			                THEN a.fsup_totalprice
			                ELSE COALESCE(a.ftotalprice, 0) / COALESCE(NULLIF(a.fcurrencyrate, 0), 1)
			           END)                                        AS fprice_fc,
			       COALESCE(NULLIF(MAX(a.fcurrencyrate), 0), 1)    AS frate
			  FROM dbo.tblstocktrans a
			 WHERE a.fcoid = p_pstrcoid
			   AND a.fdoctype IN ('PI', 'PR')
			   AND (p_rdgbranch OR a.fbrid = p_strbrid)
			   AND (p_rdgsupplier OR a.fcsaccountid = p_strsupplierid)
			   AND a.fdate >= p_dtpfromdate
			   AND a.fdate <  p_dtptodate + 1
			 GROUP BY a.fyear, a.fbrid, a.fdoctype, a.fdocno
		)
		SELECT d.fbrid,
		       d.fdocno,
		       d.fdoctype,
		       d.fdate,
		       d.fcsaccountid,
		       s.fcsaccountname,
		       -- Amount_FC: the lines in the supplier's currency + the extra costs of the document, MINUS for a PR
		       (d.fprice_fc + COALESCE(x.fexp, 0) / d.frate)
		           * CASE WHEN d.fdoctype = 'PR' THEN -1 ELSE 1 END   AS fnetdocamt_fc,
		       COALESCE(d.fnetdocamt, 0)
		           * CASE WHEN d.fdoctype = 'PR' THEN -1 ELSE 1 END   AS fnetdocamt,
		       COALESCE(NULLIF(y.fdoctypeno, ''), NULLIF(d.fdoctypeno, '')) AS fdoctypeno
		  FROM docs d
		  LEFT JOIN dbo.tblaccountcs s
		    ON s.fcoid = p_pstrcoid
		   AND s.fcsaccountid = d.fcsaccountid
		  -- the Document No. as the finance lines of the document keep it ('PI JD-2600001')
		  LEFT JOIN LATERAL (
				SELECT MAX(t.fdoctypeno) AS fdoctypeno
				  FROM dbo.tblfintrans t
				 WHERE t.fcoid = p_pstrcoid
				   AND t.fyear::text = d.fyear::text
				   AND t.fbrid = d.fbrid
				   AND t.fdoctype = d.fdoctype
				   AND t.fdocno = d.fdocno
		       ) y ON TRUE
		  -- the extra costs: the finance lines of the document after the first (fslno > 0)
		  LEFT JOIN LATERAL (
				SELECT ABS(SUM(COALESCE(t.fdebit, 0) - COALESCE(t.fcredit, 0))) AS fexp
				  FROM dbo.tblfintrans t
				 WHERE t.fcoid = p_pstrcoid
				   AND t.fyear::text = d.fyear::text
				   AND t.fbrid = d.fbrid
				   AND t.fdoctype = d.fdoctype
				   AND t.fdocno = d.fdocno
				   AND t.fslno > 0
		       ) x ON TRUE
		 ORDER BY d.fcsaccountid, d.fdate, d.fdocno;
END;
$BODY$;
ALTER PROCEDURE dbo.sp_rptsupplierpurchase(character varying, boolean, character varying, boolean, character varying, date, date, refcursor)
    OWNER TO postgres;