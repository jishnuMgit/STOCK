-- =========================================================
-- FINANCE > REPORTS > DOCUMENT LIST (the old frmRptFinDocList)
--
-- dbo.sp_rptfindoclist  the lines of the documents of one kind (Receipt, Payment, Journal, Credit Note, Debit Note),
--                       by Document No. or by Document Date, for the Print Preview of the Document List.
--
--   p_strdoctype     BR, CR, BP, CP, JV, CN, DN
--   p_rdgbyidordate  0 By Document No. (the numbers after the prefix, From .. To)
--                    1 By Document Date (From .. To)
--   p_strpoststatus  'POSTED' | 'UNPOSTED' | 'ALL'
--
-- It takes the choices of the screen as values (the old version took a ready-made WHERE text and read columns that
-- this database does not have: fchequeno, ffordocno, fcbccid, ftypeid ...), so the old one is dropped first.
--
-- One result for every kind, in Document No. and line order:
--   the document      fbrname, fdocno, fdate, fcbaccountid / fcbaccountname (the Cash/Bank account; for a Credit / Debit
--                     Note the other account), fcbccid (the cost center of the cash/bank row), freceivedfrompaidto,
--                     freference, fnote, fcsaccountid / fcsaccountname (Invoice, Supplier Invoice: the customer / supplier)
--   the line          fslno, faccountid / faccountname, fdivid, fccid, fdescription, fdebit, fcredit,
--                     ftaxableamt, fvatper, fvatamt
-- The cash/bank row that a Receipt or Payment keeps for itself (the origin ends with G) is not a line: it is left out.
-- An Invoice or Supplier Invoice keeps all its rows as lines (their origin can end with G too, e.g. UIG), so nothing is left out there.
--
-- Safe to run again.
-- =========================================================

DROP PROCEDURE IF EXISTS dbo.sp_rptfindoclist(character varying, character varying, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_rptfindoclist(
    IN    p_pstrcoid       character varying,
    IN    p_pstryear       character varying,
    IN    p_strbrid        character varying,
    IN    p_strdoctype     character varying,
    IN    p_rdgbyidordate  smallint,
    IN    p_strfromdocno   character varying DEFAULT NULL::character varying,
    IN    p_strtodocno     character varying DEFAULT NULL::character varying,
    IN    p_dtpfromdate    date              DEFAULT NULL::date,
    IN    p_dtptodate      date              DEFAULT NULL::date,
    IN    p_strpoststatus  character varying DEFAULT 'ALL'::character varying,
    INOUT p_result         refcursor         DEFAULT 'cur_rptfindoclist'::refcursor)
LANGUAGE plpgsql
AS $procedure$
DECLARE
    v_prefixlen   integer := 0;
    v_from        integer;
    v_to          integer;
    v_from_text   character varying := btrim(COALESCE(p_strfromdocno, ''));
    v_to_text     character varying := btrim(COALESCE(p_strtodocno, ''));
    v_status      character varying := upper(btrim(COALESCE(p_strpoststatus, 'ALL')));
BEGIN

    IF p_strdoctype NOT IN ('BR', 'CR', 'BP', 'CP', 'JV', 'CN', 'DN', 'INV', 'SINV') THEN
        RAISE EXCEPTION 'Unsupported document type: %', p_strdoctype;
    END IF;

    IF v_status NOT IN ('ALL', 'POSTED', 'UNPOSTED') THEN
        RAISE EXCEPTION 'Please select the ''Post Status''';
    END IF;

    IF p_rdgbyidordate = 0 THEN
        IF v_to_text = '' THEN
            v_to_text := v_from_text;
        END IF;

        v_prefixlen := COALESCE(NULLIF(dbo.getprefixlen(p_pstrcoid, p_pstryear, p_strbrid, p_strdoctype)::text, '')::integer, 0);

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

    OPEN p_result FOR
        WITH docs AS (
            -- the documents that match: the Document No., the Document Date and the Post Status are those of the document
            SELECT t.fdocno
              FROM dbo.tblfintrans t
             WHERE t.fcoid    = p_pstrcoid
               AND t.fyear    = p_pstryear
               AND t.fbrid    = p_strbrid
               AND t.fdoctype = p_strdoctype
               AND COALESCE(t.forigin, '') <> 'G'
               AND CASE
                       WHEN p_rdgbyidordate = 0 THEN
                           (CASE WHEN substring(t.fdocno FROM v_prefixlen + 1) ~ '^[0-9]+$'
                                 THEN substring(t.fdocno FROM v_prefixlen + 1)::integer
                            END) BETWEEN v_from AND v_to
                       ELSE
                           t.fdate::date BETWEEN p_dtpfromdate AND p_dtptodate
                   END
             GROUP BY t.fdocno
            HAVING v_status = 'ALL'
                OR (v_status = 'POSTED'   AND bool_or(COALESCE(t.fpost, false)))
                OR (v_status = 'UNPOSTED' AND NOT bool_or(COALESCE(t.fpost, false)))
        )
        SELECT d.fbrname,
               a.fdocno,
               a.fdate::date                    AS fdate,
               a.fcbaccountid,
               c.faccountname                   AS fcbaccountname,
               g.fcbccid,
               a.freceivedfrompaidto,
               a.freference,
               a.fnote,
               p.fcsaccountid,
               p.fcsaccountname,
               a.fslno,
               a.faccountid,
               COALESCE(b.faccountname, k.fcsaccountname) AS faccountname,
               a.fdivid,
               a.fccid,
               a.fdescription,
               COALESCE(a.fdebit, 0)            AS fdebit,
               COALESCE(a.fcredit, 0)           AS fcredit,
               COALESCE(a.ftaxableamt, 0)       AS ftaxableamt,
               COALESCE(a.fvatper, 0)           AS fvatper,
               COALESCE(a.fvatamt, 0)           AS fvatamt
          FROM dbo.tblfintrans a
          JOIN docs s
            ON s.fdocno = a.fdocno
          LEFT JOIN dbo.tblaccount b
            ON b.fcoid = a.fcoid AND b.faccountid = a.faccountid
          LEFT JOIN dbo.tblaccountcs k
            ON k.fcoid = a.fcoid AND k.fcsaccountid = a.faccountid
          LEFT JOIN dbo.tblaccount c
            ON c.fcoid = a.fcoid AND c.faccountid = a.fcbaccountid
          LEFT JOIN dbo.tblbranch d
            ON d.fcoid = a.fcoid AND d.fbrid = a.fbrid
          LEFT JOIN LATERAL (
                SELECT MAX(x.fccid) AS fcbccid
                  FROM dbo.tblfintrans x
                 WHERE x.fcoid    = a.fcoid
                   AND x.fyear    = a.fyear
                   AND x.fbrid    = a.fbrid
                   AND x.fdoctype = a.fdoctype
                   AND x.fdocno   = a.fdocno
                   AND RIGHT(COALESCE(x.forigin, ''), 1) = 'G'
          ) g ON true
          -- the customer / supplier of the document: the first row of it whose account is a customer or a supplier
          LEFT JOIN LATERAL (
                SELECT y.fcsaccountid, y.fcsaccountname
                  FROM dbo.tblfintrans x
                  JOIN dbo.tblaccountcs y
                    ON y.fcoid = x.fcoid AND y.fcsaccountid = x.faccountid
                 WHERE x.fcoid    = a.fcoid
                   AND x.fyear    = a.fyear
                   AND x.fbrid    = a.fbrid
                   AND x.fdoctype = a.fdoctype
                   AND x.fdocno   = a.fdocno
                 ORDER BY x.fslno
                 LIMIT 1
          ) p ON true
         WHERE a.fcoid    = p_pstrcoid
           AND a.fyear    = p_pstryear
           AND a.fbrid    = p_strbrid
           AND a.fdoctype = p_strdoctype
           AND (p_strdoctype IN ('INV', 'SINV') OR RIGHT(COALESCE(a.forigin, ''), 1) <> 'G')
         ORDER BY a.fdocno, a.fslno;
END;
$procedure$;
