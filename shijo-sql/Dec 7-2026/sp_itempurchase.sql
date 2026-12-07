
 DROP PROCEDURE IF EXISTS dbo.sp_rptitempurchase(character varying, character varying, boolean, boolean, character varying, date, date, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_rptitempurchase(
	IN p_pstrcoid character varying,
	IN p_strbrid character varying,
	IN p_rdgbranch boolean,
	IN p_rdgitem boolean,
	IN p_stritemid character varying,
	IN p_dtpfromdate date,
	IN p_dtptodate date,
	INOUT p_result_cursor refcursor)
LANGUAGE 'plpgsql'
AS $BODY$
BEGIN
	OPEN p_result_cursor FOR
		SELECT a.fbrid,
		       a.fdocno,
		       a.fdoctype,
		       CASE WHEN a.fdoctype = 'PI' THEN a.fpino END                      AS fpino,
		       a.fdate::date                                                      AS fdate,
		       a.fitemid,
		       CASE WHEN a.fdoctype = 'PR' THEN -COALESCE(a.fqtyout, 0)
		            ELSE COALESCE(a.fqtyin, 0) END                                AS fqty,
		       COALESCE(a.funitprice, 0)                                          AS funitprice,
		       a.fcsaccountid,
		       h.fitemname,
		       s.fcsaccountname,
		       COALESCE(NULLIF(a.fdoctypeno, ''), NULLIF(y.fdoctypeno, '')) AS fdoctypeno
		  FROM dbo.tblstocktrans a
		  LEFT JOIN dbo.tblitemhd h
		    ON h.fcoid = a.fcoid
		   AND h.fitemid = a.fitemid
		  LEFT JOIN dbo.tblaccountcs s
		    ON s.fcoid = a.fcoid
		   AND s.fcsaccountid = a.fcsaccountid
		  -- the Document No. as the finance lines of the document keep it ('PI JD-2600001')
		  LEFT JOIN LATERAL (
				SELECT MAX(t.fdoctypeno) AS fdoctypeno
				  FROM dbo.tblfintrans t
				 WHERE t.fcoid = a.fcoid
				   AND t.fyear::text = a.fyear::text
				   AND t.fbrid = a.fbrid
				   AND t.fdoctype = a.fdoctype
				   AND t.fdocno = a.fdocno
		       ) y ON TRUE
		 WHERE a.fcoid = p_pstrcoid
		   AND a.fdoctype IN ('PI', 'PR')
		   AND (p_rdgbranch OR a.fbrid = p_strbrid)
		   AND (p_rdgitem OR a.fitemid = p_stritemid)
		   AND a.fdate >= p_dtpfromdate
		   AND a.fdate <  p_dtptodate + 1
		 ORDER BY a.fitemid, a.fdate, a.fdocno, a.fslno;
END;
$BODY$;
ALTER PROCEDURE dbo.sp_rptitempurchase(character varying, character varying, boolean, boolean, character varying, date, date, refcursor)
    OWNER TO postgres;

