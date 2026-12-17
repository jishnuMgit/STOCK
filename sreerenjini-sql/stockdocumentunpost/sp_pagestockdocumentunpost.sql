-- =====================================================================
-- dbo.sp_pagestockdocumentunpost   (Stock Document Un-Post)
--
-- The Postgres version of the old SP_StockUnPost (frmStDocUnPost), written for OUR tables and for the
-- procedures that post: sp_pipost (PI), sp_sipost (SI), sp_pagestocktransferpost (ST),
-- sp_pagestockadjustmentpost (ADJ). Beginning Stock (BS) is NOT un-posted here, PR / SR have no post
-- procedure yet, so only PI, SI, ST and ADJ are accepted.
--
-- The documents are picked like the Finance un-post (sp_getfinunpost): one branch, one document type,
--   p_rdgbyidordate 0  By Document No.   the numbers after the prefix, From to To (To empty = From)
--   p_rdgbyidordate 1  By Document Date  the document date, From to To
-- Only the documents that ARE posted are taken; the others of the range are counted as skipped.
-- The branch is the document's own branch (for a Stock Transfer the From branch).
--
-- THE RULE (hard refusal): the stock and the cost are a chain. A document cannot be un-posted while a
-- document posted AFTER it (a higher posting no., fpostingno) still uses the same item in the same
-- branch - unless that document is in the same range. The message says which one. So the documents are
-- un-posted newest posting first, and the latest one can always be un-posted alone.
--
-- For every document (newest posting no. first), every line:
--   PI    receives stock:  the stock goes DOWN by the quantity and the average cost is worked back
--           ((stock x cost - qty x line cost) / (stock - qty)); when nothing is left the cost goes back to
--           the cost of the previous posted line of that item in the branch, or 0.
--   ST    the From branch (ST line):  the stock goes UP by Qty. Out (its cost is not changed);
--         the To branch (STI line):   the stock goes DOWN and its cost is worked back like a PI
--           (the line cost is the From cost, written by the post).
--   SI    the stock goes UP by Qty. Out (its cost is not changed).
--   ADJ   the stock goes back by Qty. In - Qty. Out (its cost is not changed).
--   fpreviousstock (and, when the cost is worked back, fpreviousunitcost) keep the value the row had just
--   before this change, as the post does.
--   A reversal that takes stock out stops with a message when the stock would go below 0.
-- Then, for the document:
--   tblstocktrans  fpost = false, fpostingno = NULL, funpostuserid / funpostuserdate (ST and STI lines)
--   tblfintrans    SI, ST, ADJ: the 'GP' lines the post made are DELETED; the other lines of the document
--                  (SI, PI: made when it was saved) get fpost = false
--   tblarap        PI, SI: fpost = false
--   tblunpostreposthistory   one row per document
-- (the audit row, tbluseraudit, is written by the backend)
--
-- ADDED (not in the old procedure): a Sales Invoice that is already cleared by ZATCA (fzatcacleared)
-- cannot be un-posted.
--
-- Everything is one transaction: any message below (RAISE EXCEPTION) leaves nothing changed.
--
-- INOUT  p_intunpostedcount  the number of documents un-posted
--        p_intskippedcount   the documents of the range that were not posted (nothing done to them)
--
-- Test (rolled back):
--   BEGIN;
--   CALL dbo.sp_pagestockdocumentunpost('01', '2026', 'JD', 'ST', 0, 'JD-2600001', 'JD-2600002',
--                                       NULL, NULL, 'ADMIN', NULL, 0, 0);
--   SELECT * FROM dbo.tblstockcontrol;
--   ROLLBACK;
-- =====================================================================

DROP PROCEDURE IF EXISTS dbo.sp_pagestockdocumentunpost(
    character varying, character varying, character varying, character varying, smallint,
    character varying, character varying, date, date, character varying, timestamp without time zone,
    integer, integer);

CREATE OR REPLACE PROCEDURE dbo.sp_pagestockdocumentunpost(
    IN    p_pstrcoid         varchar(3),
    IN    p_pstryear         varchar(4),
    IN    p_strbrid          varchar(3),
    IN    p_strdoctype       varchar(5),
    IN    p_rdgbyidordate    smallint,
    IN    p_strfromdocno     varchar(15)   DEFAULT NULL,
    IN    p_strtodocno       varchar(15)   DEFAULT NULL,
    IN    p_dtpfromdate      date          DEFAULT NULL,
    IN    p_dtptodate        date          DEFAULT NULL,
    IN    p_pstruserid       varchar(20)   DEFAULT NULL,
    IN    p_dtpserverdate    timestamp     DEFAULT NULL,
    INOUT p_intunpostedcount integer       DEFAULT 0,
    INOUT p_intskippedcount  integer       DEFAULT 0
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_dtype        varchar(5) := upper(btrim(COALESCE(p_strdoctype, '')));
    v_when         timestamp  := COALESCE(p_dtpserverdate, now());
    v_prefixlen    integer := 0;
    v_from         integer;
    v_to           integer;
    v_from_text    varchar := btrim(COALESCE(p_strfromdocno, ''));
    v_to_text      varchar := btrim(COALESCE(p_strtodocno, ''));

    v_doc          record;
    v_line         record;
    v_blk          record;

    v_stock        numeric(18,3);
    v_cost         numeric(18,4);
    v_stock0       numeric(18,3);
    v_qty          numeric(18,3);
    v_newcost      numeric(18,4);
    v_years        varchar[];
BEGIN
    p_intunpostedcount := 0;
    p_intskippedcount  := 0;

    IF v_dtype NOT IN ('PI', 'SI', 'ST', 'ADJ') THEN
        RAISE EXCEPTION '% documents cannot be un-posted here', v_dtype;
    END IF;

    /* ---------------------------------------------------------
       what the user asked for
    --------------------------------------------------------- */
    IF p_rdgbyidordate = 0 THEN

        IF v_to_text = '' THEN
            v_to_text := v_from_text;
        END IF;

        v_prefixlen := COALESCE(NULLIF(dbo.getprefixlen(p_pstrcoid, p_pstryear, p_strbrid, v_dtype)::text, '')::integer, 0);

        v_from := CASE
                      WHEN v_from_text ~ '^[0-9]+$' THEN v_from_text::integer
                      WHEN length(v_from_text) > v_prefixlen
                           AND substring(v_from_text FROM v_prefixlen + 1) ~ '^[0-9]+$'
                          THEN substring(v_from_text FROM v_prefixlen + 1)::integer
                  END;
        v_to   := CASE
                      WHEN v_to_text ~ '^[0-9]+$' THEN v_to_text::integer
                      WHEN length(v_to_text) > v_prefixlen
                           AND substring(v_to_text FROM v_prefixlen + 1) ~ '^[0-9]+$'
                          THEN substring(v_to_text FROM v_prefixlen + 1)::integer
                  END;

        IF v_from IS NULL OR v_to IS NULL THEN
            RAISE EXCEPTION 'Invalid Document No.';
        END IF;

    ELSIF p_rdgbyidordate = 1 THEN

        IF p_dtpfromdate IS NULL OR p_dtptodate IS NULL THEN
            RAISE EXCEPTION 'Please select the Document Date';
        END IF;

    ELSE
        RAISE EXCEPTION 'Invalid selection. Use 0 (By Document No.) or 1 (By Document Date)';
    END IF;

    /* ---------------------------------------------------------
       the documents of the range: one row each (the Stock Transfer is its ST lines; its STI lines go with it)
    --------------------------------------------------------- */
    DROP TABLE IF EXISTS tmp_tblstockunpost;

    CREATE TEMP TABLE tmp_tblstockunpost ON COMMIT DROP AS
    SELECT t.fdoctype,
           t.fdocno,
           t.fbrid,
           MAX(t.fdate)                       AS fdate,
           MAX(t.fpostingno)                  AS fpostingno,
           COALESCE(MAX(t.fnetdocamt), 0)     AS fnetdocamt,
           bool_or(COALESCE(t.fpost, false))  AS posted,
           bool_or(COALESCE(t.fzatcacleared, false)) AS zatca
      FROM dbo.tblstocktrans t
     WHERE t.fcoid    = p_pstrcoid
       AND t.fyear    = p_pstryear
       AND t.fbrid    = p_strbrid
       AND t.fdoctype = v_dtype
       AND CASE
               WHEN p_rdgbyidordate = 0 THEN
                   (CASE WHEN substring(t.fdocno FROM v_prefixlen + 1) ~ '^[0-9]+$'
                         THEN substring(t.fdocno FROM v_prefixlen + 1)::integer
                    END) BETWEEN v_from AND v_to
               ELSE
                   t.fdate::date BETWEEN p_dtpfromdate AND p_dtptodate
           END
     GROUP BY t.fdoctype, t.fdocno, t.fbrid;

    -- the ones of the range that are not posted: nothing is done to them
    SELECT COUNT(*) INTO p_intskippedcount FROM tmp_tblstockunpost WHERE NOT posted;

    DELETE FROM tmp_tblstockunpost WHERE NOT posted;

    IF NOT EXISTS (SELECT 1 FROM tmp_tblstockunpost) THEN
        RETURN;
    END IF;

    /* ---------------------------------------------------------
       the checks (nothing has been changed yet)
    --------------------------------------------------------- */
    IF EXISTS (SELECT 1 FROM tmp_tblstockunpost WHERE zatca) THEN
        SELECT r.fdocno INTO v_blk FROM tmp_tblstockunpost r WHERE r.zatca ORDER BY r.fdocno LIMIT 1;
        RAISE EXCEPTION 'Sales Invoice % is already cleared by ZATCA and cannot be un-posted', v_blk.fdocno;
    END IF;

    -- a document posted AFTER one of these, for the same item in the same branch, that is not in the range
    FOR v_blk IN
        SELECT r.fdoctype AS sdoctype,
               r.fdocno   AS sdocno,
               CASE WHEN x.fdoctype = 'STI' THEN 'ST' ELSE x.fdoctype END AS xdoctype,
               x.fdocno   AS xdocno,
               l.fbrid    AS brid,
               l.fitemid  AS itemid
          FROM tmp_tblstockunpost r
          JOIN dbo.tblstocktrans l
            ON l.fcoid = p_pstrcoid AND l.fyear = p_pstryear AND l.fdocno = r.fdocno
           AND ((l.fdoctype = r.fdoctype AND l.fbrid = r.fbrid)
                OR (r.fdoctype = 'ST' AND l.fdoctype = 'STI' AND l.fstbrid = r.fbrid))
          JOIN dbo.tblstocktrans x
            ON x.fcoid = p_pstrcoid AND x.fyear = p_pstryear
           AND x.fbrid = l.fbrid AND x.fitemid = l.fitemid
           AND COALESCE(x.fpost, false) = true
           AND COALESCE(x.fpostingno, '') > COALESCE(r.fpostingno, '')
         WHERE NOT EXISTS (
                   SELECT 1
                     FROM tmp_tblstockunpost r2
                    WHERE r2.fdocno   = x.fdocno
                      AND r2.fdoctype = CASE WHEN x.fdoctype = 'STI' THEN 'ST' ELSE x.fdoctype END
                      AND r2.fbrid    = CASE WHEN x.fdoctype = 'STI' THEN x.fstbrid ELSE x.fbrid END
               )
         ORDER BY r.fpostingno, x.fpostingno
         LIMIT 1
    LOOP
        RAISE EXCEPTION 'Cannot un-post % %. % % was posted after it for item % in branch %. Include it in the range, or un-post it first.',
            v_blk.sdoctype, v_blk.sdocno, v_blk.xdoctype, v_blk.xdocno, v_blk.itemid, v_blk.brid;
    END LOOP;

    /* ---------------------------------------------------------
       un-post, the newest posting first
    --------------------------------------------------------- */
    FOR v_doc IN
        SELECT * FROM tmp_tblstockunpost ORDER BY fpostingno DESC NULLS LAST, fdocno DESC
    LOOP

        FOR v_line IN
            SELECT l.fslno,
                   l.fdoctype,
                   l.fbrid,
                   l.fitemid,
                   COALESCE(l.fqtyin, 0)    AS qtyin,
                   COALESCE(l.fqtyout, 0)   AS qtyout,
                   COALESCE(l.funitcost, 0) AS unitcost
              FROM dbo.tblstocktrans l
             WHERE l.fcoid  = p_pstrcoid
               AND l.fyear  = p_pstryear
               AND l.fdocno = v_doc.fdocno
               AND ((l.fdoctype = v_doc.fdoctype AND l.fbrid = v_doc.fbrid)
                    OR (v_doc.fdoctype = 'ST' AND l.fdoctype = 'STI' AND l.fstbrid = v_doc.fbrid))
             ORDER BY l.fslno DESC, l.fdoctype
        LOOP

            v_stock := NULL;

            SELECT COALESCE(sc.fstock, 0), COALESCE(sc.funitcost, 0)
              INTO v_stock, v_cost
              FROM dbo.tblstockcontrol sc
             WHERE sc.fcoid   = p_pstrcoid
               AND sc.fyear   = p_pstryear
               AND sc.fbrid   = v_line.fbrid
               AND sc.fitemid = v_line.fitemid;

            IF v_stock IS NULL THEN
                RAISE EXCEPTION 'The stock of item % in branch % was not found', v_line.fitemid, v_line.fbrid;
            END IF;

            IF v_dtype = 'PI' OR v_line.fdoctype = 'STI' THEN

                -- a receipt (PI, or the To branch of a transfer): the stock goes down, the cost is worked back
                v_qty := v_line.qtyin - v_line.qtyout;

                IF v_stock - v_qty < 0 THEN
                    RAISE EXCEPTION 'Cannot un-post % %. The stock of item % in branch % would go below 0 (stock %, quantity %).',
                        v_dtype, v_doc.fdocno, v_line.fitemid, v_line.fbrid, v_stock, v_qty;
                END IF;

                v_stock0 := GREATEST(v_stock, 0);

                IF v_stock0 - v_qty > 0 THEN
                    v_newcost := GREATEST(
                        ((v_stock0 * v_cost) - (v_qty * v_line.unitcost)) / (v_stock0 - v_qty), 0);
                ELSE
                    -- nothing is left: the cost of the previous posted line of the item in the branch, or 0
                    v_newcost := NULL;

                    SELECT COALESCE(p.funitcost, 0)
                      INTO v_newcost
                      FROM dbo.tblstocktrans p
                     WHERE p.fcoid   = p_pstrcoid
                       AND p.fyear   = p_pstryear
                       AND p.fbrid   = v_line.fbrid
                       AND p.fitemid = v_line.fitemid
                       AND COALESCE(p.fpost, false) = true
                       AND COALESCE(p.fpostingno, '') < COALESCE(v_doc.fpostingno, '')
                     ORDER BY p.fpostingno DESC, p.fdocno DESC, p.fslno DESC
                     LIMIT 1;

                    v_newcost := COALESCE(v_newcost, 0);
                END IF;

                UPDATE dbo.tblstockcontrol
                   SET fpreviousstock    = COALESCE(fstock, 0),
                       fpreviousunitcost = COALESCE(funitcost, 0),
                       funitcost         = v_newcost,
                       fstock            = COALESCE(fstock, 0) - v_qty
                 WHERE fcoid   = p_pstrcoid
                   AND fyear   = p_pstryear
                   AND fbrid   = v_line.fbrid
                   AND fitemid = v_line.fitemid;

            ELSE

                -- SI, ADJ and the From branch of a transfer: the stock moves back, the cost is not changed
                v_qty := v_line.qtyout - v_line.qtyin;

                IF v_qty < 0 AND v_stock + v_qty < 0 THEN
                    RAISE EXCEPTION 'Cannot un-post % %. The stock of item % in branch % would go below 0 (stock %, quantity %).',
                        v_dtype, v_doc.fdocno, v_line.fitemid, v_line.fbrid, v_stock, -v_qty;
                END IF;

                UPDATE dbo.tblstockcontrol
                   SET fpreviousstock = COALESCE(fstock, 0),
                       fstock         = COALESCE(fstock, 0) + v_qty
                 WHERE fcoid   = p_pstrcoid
                   AND fyear   = p_pstryear
                   AND fbrid   = v_line.fbrid
                   AND fitemid = v_line.fitemid;

            END IF;

        END LOOP;

        -- the finance rows (the year of a row is the login year or the year of the document date)
        v_years := ARRAY[p_pstryear::varchar, to_char(v_doc.fdate, 'YYYY')::varchar];

        IF v_dtype IN ('SI', 'ST', 'ADJ') THEN
            -- the lines the post made
            DELETE FROM dbo.tblfintrans
             WHERE fcoid    = p_pstrcoid
               AND fyear    = ANY (v_years)
               AND fbrid    = v_doc.fbrid
               AND fdoctype IN (v_doc.fdoctype, CASE WHEN v_doc.fdoctype = 'ST' THEN 'STI' ELSE v_doc.fdoctype END)
               AND fdocno   = v_doc.fdocno
               AND forigin  = 'GP';
        END IF;

        UPDATE dbo.tblfintrans
           SET fpost = false
         WHERE fcoid    = p_pstrcoid
           AND fyear    = ANY (v_years)
           AND fbrid    = v_doc.fbrid
           AND fdoctype IN (v_doc.fdoctype, CASE WHEN v_doc.fdoctype = 'ST' THEN 'STI' ELSE v_doc.fdoctype END)
           AND fdocno   = v_doc.fdocno;

        IF v_dtype IN ('PI', 'SI') THEN
            UPDATE dbo.tblarap
               SET fpost = false
             WHERE fcoid    = p_pstrcoid
               AND fyear    = ANY (v_years)
               AND fbrid    = v_doc.fbrid
               AND fdoctype = v_doc.fdoctype
               AND fdocno   = v_doc.fdocno;
        END IF;

        -- the document itself (the ST lines and the STI lines of the To branch)
        UPDATE dbo.tblstocktrans
           SET fpost           = false,
               fpostingno      = NULL,
               funpostuserid   = p_pstruserid,
               funpostuserdate = v_when
         WHERE fcoid  = p_pstrcoid
           AND fyear  = p_pstryear
           AND fdocno = v_doc.fdocno
           AND ((fdoctype = v_doc.fdoctype AND fbrid = v_doc.fbrid)
                OR (v_doc.fdoctype = 'ST' AND fdoctype = 'STI' AND fstbrid = v_doc.fbrid));

        INSERT INTO dbo.tblunpostreposthistory (fcoid, fyear, fbrid, fdoctype, fdocno, fnetdocamt, fcuserid, fcuserdate)
        VALUES (p_pstrcoid, p_pstryear::smallint, v_doc.fbrid, v_doc.fdoctype, v_doc.fdocno, v_doc.fnetdocamt, p_pstruserid, v_when);

        p_intunpostedcount := p_intunpostedcount + 1;

    END LOOP;
END;
$$;
