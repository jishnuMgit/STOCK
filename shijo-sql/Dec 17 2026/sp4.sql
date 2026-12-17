CREATE OR REPLACE PROCEDURE dbo.sp_pagegetstockdocumentpost(
    IN    p_strmode          character varying,
    IN    p_pstrcoid         character varying,
    IN    p_pstryear         character varying,
    IN    p_strbrid          character varying,
    IN    p_strdoctype       character varying,
    IN    p_strdocno         character varying DEFAULT NULL::character varying,
    IN    p_intmonth         smallint          DEFAULT NULL::smallint,
    IN    p_pstruserid       character varying DEFAULT NULL::character varying,
    IN    p_dtpserverdate    timestamp without time zone DEFAULT NULL::timestamp without time zone,
    INOUT p_intpostedcount   integer           DEFAULT 0,
    INOUT p_result_cursor    refcursor         DEFAULT 'cur_stockdocumentpost'::refcursor)
 LANGUAGE plpgsql
AS $procedure$
BEGIN

    /* ---------------------------------------------------------
       G - the documents that are not posted yet (SP_GetStockPost)
    --------------------------------------------------------- */
    IF p_strmode = 'G' THEN

        IF p_strdoctype IN ('SI', 'SR') THEN

            OPEN p_result_cursor FOR
                SELECT
                    t.fdocno                            AS fdocno,
                    to_char(MAX(t.fdate), 'YYYY-MM-DD') AS fdate,
                    MAX(t.fcsaccountid)                 AS fcsaccountid,
                    MAX(t.fnetdocamt)                   AS fdocamt
                FROM dbo.tblstocktrans t
                WHERE t.fcoid    = p_pstrcoid
                  AND t.fbrid    = p_strbrid
                  AND t.fdoctype = p_strdoctype
                  AND t.fyear    = p_pstryear
                  AND EXTRACT(MONTH FROM t.fdate) = p_intmonth
                  AND t.fpost    = false
                GROUP BY t.fdocno
                ORDER BY MAX(t.fdate), t.fdocno;

        ELSIF p_strdoctype IN ('PI', 'PR', 'ST', 'ADJ', 'BS') THEN

            OPEN p_result_cursor FOR
                SELECT
                    t.fdocno                            AS fdocno,
                    to_char(MAX(t.fdate), 'YYYY-MM-DD') AS fdate,
                    MAX(t.fcsaccountid)                 AS fcsaccountid,
                    SUM(t.ftotalcost)                   AS fdocamt
                FROM dbo.tblstocktrans t
                WHERE t.fcoid    = p_pstrcoid
                  AND t.fbrid    = p_strbrid
                  AND t.fdoctype = p_strdoctype
                  AND t.fyear    = p_pstryear
                  AND EXTRACT(MONTH FROM t.fdate) = p_intmonth
                  AND t.fpost    = false
                GROUP BY t.fdocno
                ORDER BY MAX(t.fdate), t.fdocno;

        ELSE

            -- any other document type has nothing to post: an empty list
            OPEN p_result_cursor FOR
                SELECT
                    NULL::character varying AS fdocno,
                    NULL::character varying AS fdate,
                    NULL::character varying AS fcsaccountid,
                    NULL::numeric           AS fdocamt
                WHERE false;

        END IF;

    /* ---------------------------------------------------------
       P - post ONE document (SP_StockPost)
    --------------------------------------------------------- */
    ELSIF p_strmode = 'P' THEN

        p_intpostedcount := 1;

        IF p_strdoctype = 'BS' THEN

            CALL dbo.sp_pagebeginningstockpost('P', p_pstrcoid, p_pstryear, p_strbrid, p_strdoctype, p_strdocno, p_pstruserid, p_dtpserverdate);

        ELSIF p_strdoctype = 'PI' THEN

            CALL dbo.sp_pipost('P', p_pstrcoid, p_pstryear, p_strbrid, p_strdoctype, p_strdocno, p_pstruserid);

        ELSIF p_strdoctype = 'ADJ' THEN

            CALL dbo.sp_pagestockadjustmentpost('P', p_pstrcoid, p_pstryear, p_strbrid, p_strdoctype, p_strdocno, p_pstruserid, p_dtpserverdate);

        ELSIF p_strdoctype = 'ST' THEN

            CALL dbo.sp_pagestocktransferpost('P', p_pstrcoid, p_pstryear, p_strbrid, p_strdoctype, p_strdocno, p_pstruserid, p_dtpserverdate);

        ELSIF p_strdoctype = 'SI' THEN

            -- the Sales Invoice post (the old SP_SIPost); its last argument is the time of the post (p_dtpuserdate)
            CALL dbo.sp_sipost('P', p_pstrcoid, p_pstryear, p_strbrid, p_strdoctype, p_strdocno, p_pstruserid, p_dtpserverdate);

        ELSIF p_strdoctype IN ('PR', 'SR') THEN

            -- SP_PRPost / SP_SRPost are not built yet
            RAISE EXCEPTION 'The post of the document type % is not available yet', p_strdoctype;

        ELSE

            RAISE EXCEPTION 'The document type % cannot be posted here', p_strdoctype;

        END IF;

    ELSE

        RAISE EXCEPTION 'Unknown mode %', p_strmode;

    END IF;

END;
$procedure$;