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
--                     freference, fnote, fcuserid / fcuserdate (who saved the document and when: Prepared By),
--                     fjvtypename (Journal: the Type, e.g. Standard),
--                     fcsaccountid / fcsaccountname (Invoice, Supplier Invoice: the customer / supplier)
--   the line          fslno, faccountid / faccountname, fdivid, fccid, fdescription, fdebit, fcredit,
--                     ftaxableamt, fvatper, fvatamt
-- An Invoice (INV) is read from dbo.tblinvoice (what the Invoice screen saved: its lines with the VAT Slab, Amt. Ex. VAT, VAT Amt.,
--   Amt. In. VAT, the Customer, the Reference, the Payment Terms and the Note), not from the posted rows of tblfintrans:
--   fslno, fdescription, fvatslab, ftaxableamt (= Amt. Ex. VAT), fvatper, fvatamt, famtinvat, fpaymentterms. Its Post Status is
--   that of its posted rows in tblfintrans.
-- A Supplier Invoice (SINV) is read from dbo.tblsupplierinvoice (what the Supplier Invoice screen saved: its lines with the Account, C.C. ID,
--   VAT Slab, Amt. Ex. VAT, VAT Amt., Amt. In. VAT, the Supplier or Misc. Supplier, Sup. Invoice No. / Date, Description and Note):
--   freference (= Sup. Invoice No.), fsupplierinvdate, fgldescription, fmisccsaccountid / fmisccsaccountname, faccountid / faccountname, fccid,
--   fvatslab, ftaxableamt (= Amt. Ex. VAT), fvatper, fvatamt, famtinvat. Its Post Status is that of its posted rows in tblfintrans.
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

    -- Invoice: the lines the Invoice screen saved
    IF p_strdoctype = 'INV' THEN
        OPEN p_result FOR
            SELECT d.fbrname,
                   i.fdocno,
                   i.fdate::date                    AS fdate,
                   i.freference,
                   i.fnote,
                   i.fcuserid,
                   i.fcuserdate,
                   i.fcustomerid                    AS fcsaccountid,
                   k.fcsaccountname,
                   i.fpaymentterms,
                   i.fslno,
                   i.fdescription,
                   i.fvatslab,
                   COALESCE(i.famtexvat, 0)         AS ftaxableamt,
                   COALESCE(i.fvatper, 0)           AS fvatper,
                   COALESCE(i.fvatamt, 0)           AS fvatamt,
                   COALESCE(i.famtinvat, 0)         AS famtinvat
              FROM dbo.tblinvoice i
              LEFT JOIN dbo.tblbranch d
                ON d.fcoid = i.fcoid AND d.fbrid = i.fbrid
              LEFT JOIN dbo.tblaccountcs k
                ON k.fcoid = i.fcoid AND k.fcsaccountid = i.fcustomerid
             WHERE i.fcoid    = p_pstrcoid
               AND i.fyear    = p_pstryear
               AND i.fbrid    = p_strbrid
               AND i.fdoctype = 'INV'
               AND CASE
                       WHEN p_rdgbyidordate = 0 THEN
                           (CASE WHEN substring(i.fdocno FROM v_prefixlen + 1) ~ '^[0-9]+$'
                                 THEN substring(i.fdocno FROM v_prefixlen + 1)::integer
                            END) BETWEEN v_from AND v_to
                       ELSE
                           i.fdate::date BETWEEN p_dtpfromdate AND p_dtptodate
                   END
               AND (v_status = 'ALL'
                    OR (v_status = 'POSTED' AND EXISTS (SELECT 1 FROM dbo.tblfintrans t
                                                         WHERE t.fcoid = i.fcoid AND t.fyear = i.fyear AND t.fbrid = i.fbrid
                                                           AND t.fdoctype = 'INV' AND t.fdocno = i.fdocno
                                                           AND COALESCE(t.fpost, false)))
                    OR (v_status = 'UNPOSTED' AND NOT EXISTS (SELECT 1 FROM dbo.tblfintrans t
                                                               WHERE t.fcoid = i.fcoid AND t.fyear = i.fyear AND t.fbrid = i.fbrid
                                                                 AND t.fdoctype = 'INV' AND t.fdocno = i.fdocno
                                                                 AND COALESCE(t.fpost, false))))
             ORDER BY i.fdocno, i.fslno;

        RETURN;
    END IF;

    -- Supplier Invoice: the lines the Supplier Invoice screen saved
    IF p_strdoctype = 'SINV' THEN
        OPEN p_result FOR
            SELECT d.fbrname,
                   s.fdocno,
                   s.fdate::date                    AS fdate,
                   s.fsupplierinvno                 AS freference,
                   s.fsupplierinvdate::date         AS fsupplierinvdate,
                   s.fgldescription,
                   s.fnote,
                   s.fcuserid,
                   s.fcuserdate,
                   s.fsupplierid                    AS fcsaccountid,
                   k.fcsaccountname,
                   CASE WHEN COALESCE(s.fmisccs, false) THEN s.fmisccsaccountid END      AS fmisccsaccountid,
                   CASE WHEN COALESCE(s.fmisccs, false) THEN m.fmisccsaccountname END    AS fmisccsaccountname,
                   s.fslno,
                   s.fcreditdebitaccountid          AS faccountid,
                   b.faccountname,
                   s.fccid,
                   s.fvatslab,
                   COALESCE(s.famtexvat, 0)         AS ftaxableamt,
                   COALESCE(s.fvatper, 0)           AS fvatper,
                   COALESCE(s.fvatamt, 0)           AS fvatamt,
                   COALESCE(s.famtinvat, 0)         AS famtinvat
              FROM dbo.tblsupplierinvoice s
              LEFT JOIN dbo.tblbranch d
                ON d.fcoid = s.fcoid AND d.fbrid = s.fbrid
              LEFT JOIN dbo.tblaccountcs k
                ON k.fcoid = s.fcoid AND k.fcsaccountid = s.fsupplierid
              LEFT JOIN dbo.tblaccountmisccs m
                ON m.fcoid = s.fcoid AND m.fmisccsaccountid = s.fmisccsaccountid
              LEFT JOIN dbo.tblaccount b
                ON b.fcoid = s.fcoid AND b.faccountid = s.fcreditdebitaccountid
             WHERE s.fcoid    = p_pstrcoid
               AND s.fyear    = p_pstryear
               AND s.fbrid    = p_strbrid
               AND s.fdoctype = 'SINV'
               AND CASE
                       WHEN p_rdgbyidordate = 0 THEN
                           (CASE WHEN substring(s.fdocno FROM v_prefixlen + 1) ~ '^[0-9]+$'
                                 THEN substring(s.fdocno FROM v_prefixlen + 1)::integer
                            END) BETWEEN v_from AND v_to
                       ELSE
                           s.fdate::date BETWEEN p_dtpfromdate AND p_dtptodate
                   END
               AND (v_status = 'ALL'
                    OR (v_status = 'POSTED' AND EXISTS (SELECT 1 FROM dbo.tblfintrans t
                                                         WHERE t.fcoid = s.fcoid AND t.fyear = s.fyear AND t.fbrid = s.fbrid
                                                           AND t.fdoctype = 'SINV' AND t.fdocno = s.fdocno
                                                           AND COALESCE(t.fpost, false)))
                    OR (v_status = 'UNPOSTED' AND NOT EXISTS (SELECT 1 FROM dbo.tblfintrans t
                                                               WHERE t.fcoid = s.fcoid AND t.fyear = s.fyear AND t.fbrid = s.fbrid
                                                                 AND t.fdoctype = 'SINV' AND t.fdocno = s.fdocno
                                                                 AND COALESCE(t.fpost, false))))
             ORDER BY s.fdocno, s.fslno;

        RETURN;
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
               a.fcuserid,
               a.fcuserdate,
               jt.fpname                        AS fjvtypename,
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
          LEFT JOIN dbo.tblfinparam jt
            ON jt.fptype = 'JVTP' AND jt.fpid = a.fjvtype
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
