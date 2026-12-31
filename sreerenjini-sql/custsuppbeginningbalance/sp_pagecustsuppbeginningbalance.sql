-- =====================================================================
-- Customer/Supplier Beginning Balance (mnuCustSuppBeginningBalance)
-- Run this file once. It adds the procedure dbo.sp_pagecustsuppbeginningbalance.
-- The lines are kept in dbo.tblarap only (fdoctype 'BG' + fcsaccountid: GL Beginning Balance rows have no fcsaccountid).
-- dbo.tblcsbg is not used any more. dbo.tblarap is not altered.
-- The port of the old SP_frmCustBeginningBal.
--
-- EACH DIVISION HAS ITS OWN BALANCE: every mode works on the lines of one customer/supplier in ONE division
-- (p_lkpdivid; empty = the lines without a division). The parameter was p_strdivid: with the new name the server
-- cannot run against the old procedure, whose Delete would take away the lines of every division.
--
-- fdoctypeno ("BG/<Document No.>"), as on Receipt: built on the screen (utils/docTypeNo.ts getDocTypeNo), passed
-- unchanged as p_strdoctypeno.
-- =====================================================================

-- the earlier version had no p_strdoctypeno: it is dropped, or two procedures of this name would be there
drop procedure if exists dbo.sp_pagecustsuppbeginningbalance(
    varchar, varchar, varchar, varchar, varchar, varchar, smallint, timestamp,
    numeric, numeric, varchar, varchar, varchar, timestamp, timestamp, refcursor);

-- ... and the version without p_strdivid (the customer's Division)
drop procedure if exists dbo.sp_pagecustsuppbeginningbalance(
    varchar, varchar, varchar, varchar, varchar, varchar, smallint, timestamp,
    numeric, numeric, varchar, varchar, varchar, timestamp, timestamp, refcursor, varchar);

-- ... and the version with p_strdivid (one division for all the lines); also lets this file be run again
drop procedure if exists dbo.sp_pagecustsuppbeginningbalance(
    varchar, varchar, varchar, varchar, varchar, varchar, smallint, timestamp,
    numeric, numeric, varchar, varchar, varchar, timestamp, timestamp, refcursor, varchar, varchar);

-- modes: GHD header (lines, creator, posted)   GTL lines   S add one line   D1 delete one line   D delete all   T post
create or replace procedure dbo.sp_pagecustsuppbeginningbalance(
    in p_strmode varchar(5),
    in p_pstrcoid varchar(3),
    in p_strcsaccountid varchar(12),
    in p_strdoctype varchar(5) default 'BG',
    in p_strbrid varchar(3) default null,
    in p_strdocno varchar(14) default null,
    in p_intslno smallint default 0,
    in p_dtpdate timestamp default null,
    in p_numdebit numeric default 0,
    in p_numcredit numeric default 0,
    in p_strdescription varchar(250) default null,
    in p_pstruserid varchar(30) default null,
    in p_strcuserid varchar(30) default null,
    in p_dtpcuserdate timestamp default null,
    in p_dtpserverdate timestamp default null,
    inout p_result_cursor refcursor default 'cur_custsuppbeginningbalance',
    in p_strdoctypeno varchar(20) default null,
    in p_lkpdivid varchar(4) default null
)
language plpgsql
as $body$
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
$body$;
