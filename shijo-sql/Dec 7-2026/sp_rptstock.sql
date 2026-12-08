-- PROCEDURE: dbo.sp_rptstock(character varying, integer, character varying, boolean, character varying, boolean, character varying, integer, character varying, character varying, character varying, date, date, boolean, refcursor)

-- DROP PROCEDURE IF EXISTS dbo.sp_rptstock(character varying, integer, character varying, boolean, character varying, boolean, character varying, integer, character varying, character varying, character varying, date, date, boolean, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_rptstock(
	IN p_strdetorsum character varying,
	IN p_lkppoststatus integer,
	IN p_pstrcoid character varying,
	IN p_rdgbranch boolean,
	IN p_strbrid character varying,
	IN p_rdgbyitem boolean,
	IN p_stritemgroupid character varying,
	IN p_rdgitem integer,
	IN p_stritemid character varying,
	IN p_strfromitemid character varying,
	IN p_strtoitemid character varying,
	IN p_strfromdate date,
	IN p_strtodate date,
	IN p_blnorderby boolean,
	IN p_result_cursor refcursor DEFAULT 'cur_rptstock'::refcursor)
LANGUAGE 'plpgsql'
AS $BODY$
DECLARE
    v_to_excl date := p_strtodate + 1;   -- the whole of the to date counts
BEGIN

    -- THE CODES (the same as the old SP_rptStock)
    --   p_lkppoststatus  0 All            1 Posted          2 Non Posted
    --   p_rdgbranch      false One Branch true All Branches
    --   p_rdgbyitem      false By Item Group, true By Item
    --   p_rdgitem        0 One Item       1 Item Range      2 All Item

    /* =====================================================
       D - DETAILED: opening row + every movement of the period
    ===================================================== */

    IF p_strdetorsum = 'D' THEN

        OPEN p_result_cursor FOR
            WITH base AS (
                SELECT a.fbrid,
                       a.fitemid,
                       a.fdate,
                       a.fdoctype,
                       a.fdocno,
                       a.fslno,
                       NULLIF(a.fpostingno, '')::bigint AS ftxnno,
                       a.funitcost,
                       COALESCE(a.fqtyin, 0)  AS fqtyin,
                       COALESCE(a.fqtyout, 0) AS fqtyout
                  FROM dbo.tblstocktrans a
                  LEFT JOIN dbo.tblitemhd b
                    ON b.fcoid = a.fcoid AND b.fitemid = a.fitemid
                 WHERE a.fcoid = p_pstrcoid
                   AND (p_rdgbranch OR a.fbrid = p_strbrid)
                   AND (p_rdgbyitem OR p_stritemgroupid IS NULL OR b.fitemgroupid = p_stritemgroupid)
                   AND (p_rdgitem <> 0 OR a.fitemid = p_stritemid)
                   AND (p_rdgitem <> 1 OR a.fitemid BETWEEN p_strfromitemid AND p_strtoitemid)
                   -- p_lkppoststatus = 0 All, 1 Posted (fpost = true), 2 Non Posted (fpost = false)
                   AND (p_lkppoststatus = 0 OR a.fpost = (p_lkppoststatus = 1))
            ),
            lines AS (
                -- opening stock: the net of everything before the from date (of each branch)
                SELECT fbrid,
                       fitemid,
                       NULL::timestamp        AS fdate,
                       'OP'::varchar          AS fdoctype,
                       NULL::varchar          AS fdocno,
                       0::smallint            AS fslno,
                       NULL::bigint           AS ftxnno,
                       NULL::numeric          AS funitcost,
                       GREATEST(SUM(fqtyin - fqtyout), 0)  AS fqtyin,
                       GREATEST(-SUM(fqtyin - fqtyout), 0) AS fqtyout,
                       0                      AS srt
                  FROM base
                 WHERE fdate < p_strfromdate
                 GROUP BY fbrid, fitemid

                UNION ALL

                -- the movements of the period
                SELECT fbrid, fitemid, fdate, fdoctype, fdocno, fslno, ftxnno, funitcost,
                       fqtyin, fqtyout, 1
                  FROM base
                 WHERE fdate >= p_strfromdate
                   AND fdate <  v_to_excl
            )
            SELECT l.fbrid,
                   l.fitemid,
                   h.fitemname,
                   l.fdate,
                   l.fdoctype,
                   l.fdocno,
                   l.ftxnno,
                   l.funitcost,
                   l.fqtyin,
                   l.fqtyout
              FROM lines l
              LEFT JOIN dbo.tblitemhd h
                ON h.fcoid = p_pstrcoid AND h.fitemid = l.fitemid
             ORDER BY l.fbrid,
                      l.fitemid,
                      l.srt,
                      CASE WHEN p_blnorderby THEN l.ftxnno END NULLS FIRST,
                      l.fdate,
                      l.fdocno,
                      l.fslno;

    /* =====================================================
       S - SUMMARY: one row per item
    ===================================================== */

    ELSIF p_strdetorsum = 'S' THEN

        OPEN p_result_cursor FOR
            WITH base AS (
                SELECT a.fbrid,
                       a.fitemid,
                       a.fdate,
                       COALESCE(a.fqtyin, 0)  AS fqtyin,
                       COALESCE(a.fqtyout, 0) AS fqtyout
                  FROM dbo.tblstocktrans a
                  LEFT JOIN dbo.tblitemhd b
                    ON b.fcoid = a.fcoid AND b.fitemid = a.fitemid
                 WHERE a.fcoid = p_pstrcoid
                   AND (p_rdgbranch OR a.fbrid = p_strbrid)
                   AND (p_rdgbyitem OR p_stritemgroupid IS NULL OR b.fitemgroupid = p_stritemgroupid)
                   AND (p_rdgitem <> 0 OR a.fitemid = p_stritemid)
                   AND (p_rdgitem <> 1 OR a.fitemid BETWEEN p_strfromitemid AND p_strtoitemid)
                   -- p_lkppoststatus = 0 All, 1 Posted (fpost = true), 2 Non Posted (fpost = false)
                   AND (p_lkppoststatus = 0 OR a.fpost = (p_lkppoststatus = 1))
                   AND a.fdate < v_to_excl
            ),
            sums AS (
                SELECT fbrid,
                       fitemid,
                       SUM(CASE WHEN fdate < p_strfromdate THEN fqtyin - fqtyout ELSE 0 END) AS fqtyop,
                       SUM(CASE WHEN fdate >= p_strfromdate THEN fqtyin  ELSE 0 END)         AS fqtyin,
                       SUM(CASE WHEN fdate >= p_strfromdate THEN fqtyout ELSE 0 END)         AS fqtyout
                  FROM base
                 GROUP BY fbrid, fitemid
            )
            SELECT s.fbrid,
                   s.fitemid,
                   h.fitemname,
                   h.funit,
                   s.fqtyop,
                   s.fqtyin,
                   s.fqtyout,
                   s.fqtyop + s.fqtyin - s.fqtyout AS fqtycl
              FROM sums s
              LEFT JOIN dbo.tblitemhd h
                ON h.fcoid = p_pstrcoid AND h.fitemid = s.fitemid
             ORDER BY s.fbrid, s.fitemid;

    ELSE

        RAISE EXCEPTION 'sp_rptstock: p_strdetorsum must be D or S (got %)', p_strdetorsum;

    END IF;

END;
$BODY$;
ALTER PROCEDURE dbo.sp_rptstock(character varying, integer, character varying, boolean, character varying, boolean, character varying, integer, character varying, character varying, character varying, date, date, boolean, refcursor)
    OWNER TO postgres;