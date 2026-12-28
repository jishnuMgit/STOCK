-- =========================================================
-- FINANCE > REPORTS > AUDIT JOURNAL (the old rptAuditJournal / rptAuditJournalRpt / SP_rptAuditJournal)
--
-- dbo.fillauditjournaldoc   the Document list: every document of the company that has To Be Post ticked, of the
--                           Stock and the Finance modules, by the module's Position No., then the document's
-- dbo.sp_rptauditjournal    the posted lines (tblfintrans) of one branch / all branches and one document / all documents,
--                           by Document No. or by Document Date, for the Print Preview of the Audit Journal
--
--   p_strbrid        the branch; '' or NULL = all branches
--   p_strdoctype     the document (BR, SI ...); '' or NULL = all the documents of the list above
--   p_rdgbyidordate  0 By Document No. (the numbers after the prefix, From .. To: one branch and one document)
--                    1 By Document Date (From .. To)
--
-- Result, ordered by Document Date, Document Type, Document No., line:
--   fdate, fdoctypeno, fslno (the Line of the report, as saved), faccountid, faccountname, fdescription, fdivid, fccid, fdebit, fcredit
--   fdoctypeno = the Doc. No. shown in the report: tblfintrans.fdoctypeno as saved (e.g. BR/JD-26000001); when it is empty
--                (older rows) it is the document type, "/" and the document no. (SI/JD-2600001)
-- Every row of the document is a line (the cash/bank row too): it is the journal as it is posted.
--
-- Safe to run again.
-- =========================================================

CREATE OR REPLACE FUNCTION dbo.fillauditjournaldoc(p_pstrcoid character varying)
RETURNS TABLE(fdoctype character varying, fdocname character varying)
LANGUAGE plpgsql
AS $function$
BEGIN
    RETURN QUERY
        SELECT t.fdoctype,
               t.fdocname
          FROM dbo.tbldocument t
          JOIN dbo.tblmodule m
            ON m.fcoid = t.fcoid AND m.fmoduleid = t.fmoduleid
         WHERE t.fcoid = p_pstrcoid
           AND t.fmoduleid IN ('STK', 'FIN')
           AND COALESCE(t.ftobepost, false)
         ORDER BY m.fpositionno, t.fpositionno, t.fdocname;
END;
$function$;

CREATE OR REPLACE PROCEDURE dbo.sp_rptauditjournal(
    IN    p_pstrcoid       character varying,
    IN    p_pstryear       character varying,
    IN    p_strbrid        character varying,
    IN    p_strdoctype     character varying,
    IN    p_rdgbyidordate  smallint,
    IN    p_strfromdocno   character varying DEFAULT NULL::character varying,
    IN    p_strtodocno     character varying DEFAULT NULL::character varying,
    IN    p_dtpfromdate    date              DEFAULT NULL::date,
    IN    p_dtptodate      date              DEFAULT NULL::date,
    INOUT p_result         refcursor         DEFAULT 'cur_rptauditjournal'::refcursor)
LANGUAGE plpgsql
AS $procedure$
DECLARE
    v_br          character varying := btrim(COALESCE(p_strbrid, ''));
    v_doc         character varying := btrim(COALESCE(p_strdoctype, ''));
    v_prefixlen   integer := 0;
    v_from        integer;
    v_to          integer;
    v_from_text   character varying := btrim(COALESCE(p_strfromdocno, ''));
    v_to_text     character varying := btrim(COALESCE(p_strtodocno, ''));
BEGIN

    -- the one document must be one of the list (Stock / Finance, To Be Post)
    IF v_doc <> '' AND NOT EXISTS (SELECT 1 FROM dbo.fillauditjournaldoc(p_pstrcoid) d WHERE d.fdoctype = v_doc) THEN
        RAISE EXCEPTION 'Unsupported document type: %', v_doc;
    END IF;

    IF p_rdgbyidordate = 0 THEN
        -- the prefix of the Document Nos. is the one of a branch and a document
        IF v_br = '' THEN
            RAISE EXCEPTION 'Please select One Branch to print By Document No.';
        END IF;

        IF v_doc = '' THEN
            RAISE EXCEPTION 'Please select One Document to print By Document No.';
        END IF;

        IF v_to_text = '' THEN
            v_to_text := v_from_text;
        END IF;

        v_prefixlen := COALESCE(NULLIF(dbo.getprefixlen(p_pstrcoid, p_pstryear, v_br, v_doc)::text, '')::integer, 0);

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
        SELECT a.fdate::date                                   AS fdate,
               COALESCE(NULLIF(TRIM(a.fdoctypeno), ''), a.fdoctype || '/' || a.fdocno) AS fdoctypeno,
               a.fslno,
               a.faccountid,
               COALESCE(b.faccountname, k.fcsaccountname)      AS faccountname,
               a.fdescription,
               -- Division only on a customer or supplier account
               CASE WHEN b.fgcs IN ('C', 'S') OR (b.faccountid IS NULL AND k.fcsaccountid IS NOT NULL)
                    THEN a.fdivid
               END                                              AS fdivid,
               a.fccid,
               COALESCE(a.fdebit, 0)                           AS fdebit,
               COALESCE(a.fcredit, 0)                          AS fcredit
          FROM dbo.tblfintrans a
          JOIN dbo.tbldocument c
            ON c.fcoid = a.fcoid AND c.fdoctype = a.fdoctype
           AND c.fmoduleid IN ('STK', 'FIN')
           AND COALESCE(c.ftobepost, false)
          LEFT JOIN dbo.tblaccount b
            ON b.fcoid = a.fcoid AND b.faccountid = a.faccountid
          LEFT JOIN dbo.tblaccountcs k
            ON k.fcoid = a.fcoid AND k.fcsaccountid = a.faccountid
         WHERE a.fcoid = p_pstrcoid
           AND a.fyear = p_pstryear
           AND (v_br = ''  OR a.fbrid    = v_br)
           AND (v_doc = '' OR a.fdoctype = v_doc)
           AND CASE
                   WHEN p_rdgbyidordate = 0 THEN
                       (CASE WHEN substring(a.fdocno FROM v_prefixlen + 1) ~ '^[0-9]+$'
                             THEN substring(a.fdocno FROM v_prefixlen + 1)::integer
                        END) BETWEEN v_from AND v_to
                   ELSE
                       a.fdate::date BETWEEN p_dtpfromdate AND p_dtptodate
               END
         ORDER BY a.fdate::date, a.fdoctype, a.fdocno, a.fslno;
END;
$procedure$;
