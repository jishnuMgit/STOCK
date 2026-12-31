
 DROP PROCEDURE IF EXISTS dbo.sp_pagecustsuppbeginningbalance(character varying, character varying, character varying, character varying, character varying, character varying, smallint, timestamp without time zone, numeric, numeric, character varying, character varying, character varying, timestamp without time zone, timestamp without time zone, refcursor, character varying, character varying);

CREATE OR REPLACE PROCEDURE dbo.sp_pagecustsuppbeginningbalance(
	IN p_strmode character varying,
	IN p_pstrcoid character varying,
	IN p_strcsaccountid character varying,
	IN p_strdoctype character varying DEFAULT 'BG'::character varying,
	IN p_strbrid character varying DEFAULT NULL::character varying,
	IN p_strdocno character varying DEFAULT NULL::character varying,
	IN p_intslno smallint DEFAULT 0,
	IN p_dtpdate timestamp without time zone DEFAULT NULL::timestamp without time zone,
	IN p_numdebit numeric DEFAULT 0,
	IN p_numcredit numeric DEFAULT 0,
	IN p_strdescription character varying DEFAULT NULL::character varying,
	IN p_pstruserid character varying DEFAULT NULL::character varying,
	IN p_strcuserid character varying DEFAULT NULL::character varying,
	IN p_dtpcuserdate timestamp without time zone DEFAULT NULL::timestamp without time zone,
	IN p_dtpserverdate timestamp without time zone DEFAULT NULL::timestamp without time zone,
	INOUT p_result_cursor refcursor DEFAULT 'cur_custsuppbeginningbalance'::refcursor,
	IN p_strdoctypeno character varying DEFAULT NULL::character varying,
	IN p_lkpdivid character varying DEFAULT NULL::character varying)
LANGUAGE 'plpgsql'
AS $BODY$
declare
    v_fyear varchar(4);
    v_slnosub smallint;
    v_gaccountid varchar(12);
    v_gcs varchar(1);
    v_doctypeno varchar(20) := nullif(trim(p_strdoctypeno), '');
    v_modify boolean;
    v_divid varchar(4) := coalesce(trim(p_lkpdivid), '');
begin

    if p_strmode = 'GHD' then

        open p_result_cursor for
            select
                count(*)::int as flines,
                min(a.fcuserid) as fcuserid,
                to_char(min(a.fcuserdate), 'YYYY-MM-DD HH24:MI:SS.US') as fcuserdateraw,
                -- the page's C.: / M.: (who saved / last modified, and when)
                to_char(min(a.fcuserdate), 'DD Mon YYYY HH24:MI:SS') as fcuserdate,
                max(a.fmuserid) as fmuserid,
                to_char(max(a.fmuserdate), 'DD Mon YYYY HH24:MI:SS') as fmuserdate,
                coalesce(bool_or(a.fpost), false) as fpost
            from dbo.tblarap a
            where a.fcoid = p_pstrcoid
              and a.fdoctype = p_strdoctype
              and a.fcsaccountid = p_strcsaccountid
              and coalesce(trim(a.fdivid), '') = v_divid;

    elsif p_strmode = 'GTL' then

        open p_result_cursor for
            select
                a.fslno,
                a.fbrid,
                a.fdocno,
                a.fdoctypeno,
                to_char(a.fdate, 'YYYY-MM-DD') as fdate,
                a.fdebit,
                a.fcredit,
                a.fdescription,
                a.fdivid
            from dbo.tblarap a
            where a.fcoid = p_pstrcoid
              and a.fdoctype = p_strdoctype
              and a.fcsaccountid = p_strcsaccountid
              and coalesce(trim(a.fdivid), '') = v_divid
            order by a.fslno;

    elsif p_strmode = 'S' then

        -- a creator passed in = the balance is being modified
        if v_doctypeno is null then
            raise exception 'p_strdoctypeno is required for mode S. Document: %', p_strdocno;
        end if;

        v_modify := nullif(p_strcuserid, '') is not null;
        v_fyear := extract(year from p_dtpdate)::int::text;

        -- the GL account, and whether it is a supplier (S) or a customer (C)
        select a.fgaccountid, a.fcs
          into v_gaccountid, v_gcs
          from dbo.tblaccountcs a
         where a.fcoid = p_pstrcoid
           and a.fcsaccountid = p_strcsaccountid;

        -- two customers can have the same Document No. on the same line: the sub number keeps the keys apart
        select coalesce(max(a.fslnosub), 0) + 1
          into v_slnosub
          from dbo.tblarap a
         where a.fcoid = p_pstrcoid
           and a.fyear = v_fyear
           and a.fbrid = p_strbrid
           and a.fdoctype = p_strdoctype
           and a.fdocno = p_strdocno
           and a.fslno = p_intslno;

        insert into dbo.tblarap
            (fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, fslno, fslnosub, fdate, fapplydate, fapplyyear,
             faccountid, fgaccountid, fcsaccountid, fgcs, fccid, fdescription, fdocamt, fdebit, fcredit, fpost,
             fcuserid, fcuserdate, fmuserid, fmuserdate, fdivid)
        values
            (p_pstrcoid, v_fyear, p_strbrid, p_strdoctype, p_strdocno, v_doctypeno, p_intslno, v_slnosub, p_dtpdate, p_dtpdate, v_fyear::smallint,
             p_strcsaccountid, v_gaccountid, p_strcsaccountid, v_gcs, '', coalesce(p_strdescription, ''),
             coalesce(p_numdebit, 0) - coalesce(p_numcredit, 0),
             coalesce(p_numdebit, 0), coalesce(p_numcredit, 0), false,
             case when v_modify then p_strcuserid else p_pstruserid end,
             case when v_modify then p_dtpcuserdate else coalesce(p_dtpserverdate, now()) end,
             case when v_modify then p_pstruserid else null end,
             case when v_modify then coalesce(p_dtpserverdate, now()) else null end,
             nullif(v_divid, ''));

    elsif p_strmode = 'D1' then

        -- one line, by its line number; the other lines are not touched
        delete from dbo.tblarap
         where fcoid = p_pstrcoid
           and fdoctype = p_strdoctype
           and fcsaccountid = p_strcsaccountid
           and coalesce(trim(fdivid), '') = v_divid
           and fslno = p_intslno;

    elsif p_strmode = 'D' then

        delete from dbo.tblarap
         where fcoid = p_pstrcoid
           and fdoctype = p_strdoctype
           and fcsaccountid = p_strcsaccountid
           and coalesce(trim(fdivid), '') = v_divid;

    elsif p_strmode = 'T' then

        update dbo.tblarap
           set fpost = true
         where fcoid = p_pstrcoid
           and fdoctype = p_strdoctype
           and fcsaccountid = p_strcsaccountid
           and coalesce(trim(fdivid), '') = v_divid;

    end if;

end;
$BODY$;
ALTER PROCEDURE dbo.sp_pagecustsuppbeginningbalance(character varying, character varying, character varying, character varying, character varying, character varying, smallint, timestamp without time zone, numeric, numeric, character varying, character varying, character varying, timestamp without time zone, timestamp without time zone, refcursor, character varying, character varying)
    OWNER TO postgres;
