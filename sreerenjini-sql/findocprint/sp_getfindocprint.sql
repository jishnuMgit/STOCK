-- =========================================================
-- FINANCE > TRANSACTION > DOCUMENT PRINT (the old frmFinDocPrint)
--
-- dbo.fillfindocprint    the Document list: every Finance document of the company, by Position No. (the old FillCombos)
-- dbo.sp_getfindocprint  the Document Nos. that are printed (the pages themselves come from the print procedures of
--                        Receipt, Payment, Journal and Invoice, one document at a time)
--
--   p_rdgbyidordate  0 By Document No. (the numbers after the prefix, From .. To)
--                    1 By Document Date (From .. To)
--   p_strpoststatus  'POSTED' | 'UNPOSTED' | 'ALL'
--
-- Rows with forigin = 'G' are left out, as the old form did.
--
-- Safe to run again.
-- =========================================================

CREATE OR REPLACE FUNCTION dbo.fillfindocprint(p_pstrcoid character varying)
RETURNS TABLE(fdoctype character varying, fdocname character varying)
LANGUAGE plpgsql
AS $function$
BEGIN
    RETURN QUERY
        SELECT t.fdoctype,
               t.fdocname
          FROM dbo.tbldocument t
         WHERE t.fcoid = p_pstrcoid
           AND t.fmoduleid = 'FIN'
         ORDER BY t.fpositionno, t.fdocname;
END;
$function$;

CREATE OR REPLACE PROCEDURE dbo.sp_getfindocprint(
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
    INOUT p_result_cursor  refcursor         DEFAULT 'cur_findocprint'::refcursor)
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

    OPEN p_result_cursor FOR
        SELECT t.fdocno,
               MAX(t.fdate) AS fdate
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
         ORDER BY t.fdocno;
END;
$procedure$;
