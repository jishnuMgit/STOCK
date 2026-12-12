-- =====================================================================
-- dbo.sp_getfinpost   (Document Post - Finance > Transaction > Document Post, mnuFinDocPost)
--
-- The port of the old SP_GetFinPost: it only FINDS the documents to be posted (nothing is changed). It gives back a
-- cursor with the documents (fdoctype, fdocno, fdate) of ONE branch that are not posted yet, picked by:
--   p_rdgbyidordate  0  By Document No.     p_strfromdocno .. p_strtodocno (one document type only)
--                    1  By Document Date    p_dtpfromdate .. p_dtptodate
--                    2  Beginning Balance   the document type BG, nothing else is used
--   p_strdoctype     the document type; NULL or '' = ALL the finance documents (the types of dbo.fillfindocpost,
--                    "To Be Post" on the Document screen) - then only By Document Date is possible
--
-- A Document No. is typed with its prefix (JD-26000011) or as the bare number (11); the prefix length is
-- dbo.getprefixlen(company, year, branch, type). To No. empty = From No.
--
-- The document filter of the old SP_GetFinPost was a fixed list of types (BR, CR, BP, CP, JV, DN, CN); here the list is the
-- "To Be Post" documents of dbo.fillfindocpost.
--
-- Each document found is posted with dbo.sp_finpost (the old SP_FinPost), one by one, in ONE transaction -
-- Backend/services/Finance/Transaction/documentPostService.ts:
--   BEGIN;
--   CALL dbo.sp_getfinpost(p_pstrcoid => '01', p_pstryear => '2026', p_strbrid => 'JD', p_strdoctype => 'BR',
--        p_rdgbyidordate => 0::smallint, p_strfromdocno => 'JD-26000011', p_strtodocno => 'JD-26000011',
--        p_result_cursor => 'cur_finpost');
--   FETCH ALL FROM "cur_finpost";
-- =====================================================================

DROP PROCEDURE IF EXISTS dbo.sp_getfinpost(character varying, character varying, character varying, character varying, smallint, character varying, character varying, date, date, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_getfinpost(
    IN    p_pstrcoid         character varying,
    IN    p_pstryear         character varying,
    IN    p_strbrid          character varying,
    IN    p_strdoctype       character varying,
    IN    p_rdgbyidordate    smallint,
    IN    p_strfromdocno     character varying DEFAULT NULL::character varying,
    IN    p_strtodocno       character varying DEFAULT NULL::character varying,
    IN    p_dtpfromdate      date              DEFAULT NULL::date,
    IN    p_dtptodate        date              DEFAULT NULL::date,
    INOUT p_result_cursor    refcursor         DEFAULT 'cur_finpost'::refcursor)
 LANGUAGE plpgsql
AS $procedure$
DECLARE
    v_types       character varying[];
    v_prefixlen   integer := 0;
    v_from        integer;
    v_to          integer;
    v_from_text   character varying := btrim(COALESCE(p_strfromdocno, ''));
    v_to_text     character varying := btrim(COALESCE(p_strtodocno, ''));
BEGIN

    /* ---------------------------------------------------------
       the document types to look for
    --------------------------------------------------------- */
    IF p_rdgbyidordate = 2 THEN
        v_types := ARRAY['BG'];
    ELSIF COALESCE(p_strdoctype, '') = '' THEN
        v_types := ARRAY(SELECT d.fdoctype FROM dbo.fillfindocpost(p_pstrcoid) d);
    ELSE
        v_types := ARRAY[p_strdoctype];
    END IF;

    /* ---------------------------------------------------------
       By Document No.: the numbers (after the prefix) of From and To
    --------------------------------------------------------- */
    IF p_rdgbyidordate = 0 THEN

        IF array_length(v_types, 1) IS DISTINCT FROM 1 THEN
            RAISE EXCEPTION 'Please select ''By Document Date'' to post all the documents';
        END IF;

        IF v_to_text = '' THEN
            v_to_text := v_from_text;
        END IF;

        v_prefixlen := COALESCE(NULLIF(dbo.getprefixlen(p_pstrcoid, p_pstryear, p_strbrid, v_types[1])::text, '')::integer, 0);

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

    END IF;

    /* ---------------------------------------------------------
       the documents (not posted yet) that are picked
    --------------------------------------------------------- */
    OPEN p_result_cursor FOR
        SELECT t.fdoctype,
               t.fdocno,
               MAX(t.fdate) AS fdate
          FROM dbo.tblfintrans t
         WHERE t.fcoid    = p_pstrcoid
           AND t.fyear    = p_pstryear
           AND t.fbrid    = p_strbrid
           AND t.fdoctype = ANY (v_types)
           AND t.fpost    = false
           AND CASE
                   WHEN p_rdgbyidordate = 0 THEN
                       (CASE WHEN substring(t.fdocno FROM v_prefixlen + 1) ~ '^[0-9]+$'
                             THEN substring(t.fdocno FROM v_prefixlen + 1)::integer
                        END) BETWEEN v_from AND v_to
                   WHEN p_rdgbyidordate = 1 THEN
                       t.fdate::date BETWEEN p_dtpfromdate AND p_dtptodate
                   ELSE true
               END
         GROUP BY t.fdoctype, t.fdocno
         ORDER BY MAX(t.fdate), t.fdoctype, t.fdocno;

END;
$procedure$;
