-- =====================================================================
-- Customer/Supplier Beginning Balance (mnuCustSuppBeginningBalance)
-- Run this file once. It adds the table dbo.tblcsbg and the procedure dbo.sp_pagecsbeginningbalance.
-- dbo.tblarap is not altered: the procedure only writes this screen's rows into it (fdoctype 'BG' + fcsaccountid).
-- The port of the old SP_frmCustBeginningBal.
--
-- tblcsbg: the given design without fintdocno (skipped when the table is there already). Its user id columns are
-- varchar(20) and tblarap's are varchar(30), so the procedure cuts a longer user id to 20 for tblcsbg.
-- =====================================================================

create table if not exists dbo.tblcsbg
(
    fcoid varchar(3) not null,
    fyear varchar(4) not null,
    fbrid varchar(3) not null,
    fdoctype varchar(5) not null,
    fdocno varchar(15) not null,
    fdoctypeno varchar(20),
    fslno smallint not null default 1,
    fslno_sub smallint not null default 1,
    fdate timestamp without time zone,
    fcheckin timestamp without time zone,
    fgaccountid varchar(12),
    fcsaccountid varchar(12),
    faccountid varchar(12),
    fgcs varchar(1),
    fccid varchar(8) default '',
    fdescription varchar(250),
    fdebit numeric(18,2) default 0,
    fcredit numeric(18,2) default 0,
    fpost boolean default false,
    fuserid varchar(20),
    fuserdate timestamp without time zone,
    fcuserid varchar(20),
    fcuserdate timestamp without time zone,
    fmuserid varchar(20),
    fmuserdate timestamp without time zone,
    fdivid varchar(4),
    fapplydate timestamp without time zone,
    fapplyyear smallint,

    constraint pk_tblcsbg primary key (fcoid, fyear, fbrid, fdoctype, fdocno, fslno, fslno_sub)
);

-- fdoctypeno ("BG/<Document No.>"), as on Receipt: built on the screen (utils/docTypeNo.ts getDocTypeNo), passed
-- unchanged as p_strdoctypeno and stored in tblarap and tblcsbg.
alter table dbo.tblcsbg add column if not exists fdoctypeno varchar(20);

-- the earlier version had no p_strdoctypeno: it is dropped, or two procedures of this name would be there
drop procedure if exists dbo.sp_pagecsbeginningbalance(
    varchar, varchar, varchar, varchar, varchar, varchar, smallint, timestamp,
    numeric, numeric, varchar, varchar, varchar, timestamp, timestamp, refcursor);

-- modes: GHD header (lines, creator, posted)   GTL lines   S add one line   D1 delete one line   D delete all   T post
create or replace procedure dbo.sp_pagecsbeginningbalance(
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
    inout p_result_cursor refcursor default 'cur_csbeginningbalance',
    in p_strdoctypeno varchar(20) default null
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
begin

    if p_strmode = 'GHD' then

        -- posted: in either table (a post from the Beginning Balance screen marks tblarap only)
        open p_result_cursor for
            select
                count(*)::int as flines,
                coalesce(
                    (select min(a.fcuserid) from dbo.tblarap a
                      where a.fcoid = p_pstrcoid
                        and a.fdoctype = p_strdoctype
                        and a.fcsaccountid = p_strcsaccountid),
                    min(c.fcuserid)) as fcuserid,
                to_char(min(c.fcuserdate), 'YYYY-MM-DD HH24:MI:SS.US') as fcuserdateraw,
                -- the page's C.: / M.: (who saved / last modified, and when)
                to_char(min(c.fcuserdate), 'DD Mon YYYY HH24:MI:SS') as fcuserdate,
                max(c.fmuserid) as fmuserid,
                to_char(max(c.fmuserdate), 'DD Mon YYYY HH24:MI:SS') as fmuserdate,
                (coalesce(bool_or(c.fpost), false)
                 or exists (select 1 from dbo.tblarap a
                             where a.fcoid = p_pstrcoid
                               and a.fdoctype = p_strdoctype
                               and a.fcsaccountid = p_strcsaccountid
                               and a.fpost)) as fpost
            from dbo.tblcsbg c
            where c.fcoid = p_pstrcoid
              and c.fdoctype = p_strdoctype
              and c.fcsaccountid = p_strcsaccountid;

    elsif p_strmode = 'GTL' then

        open p_result_cursor for
            select
                c.fslno,
                c.fbrid,
                c.fdocno,
                c.fdoctypeno,
                to_char(c.fdate, 'YYYY-MM-DD') as fdate,
                c.fdebit,
                c.fcredit,
                c.fdescription
            from dbo.tblcsbg c
            where c.fcoid = p_pstrcoid
              and c.fdoctype = p_strdoctype
              and c.fcsaccountid = p_strcsaccountid
            order by c.fslno;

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
        select coalesce(max(c.fslno_sub), 0) + 1
          into v_slnosub
          from dbo.tblcsbg c
         where c.fcoid = p_pstrcoid
           and c.fyear = v_fyear
           and c.fbrid = p_strbrid
           and c.fdoctype = p_strdoctype
           and c.fdocno = p_strdocno
           and c.fslno = p_intslno;

        insert into dbo.tblarap
            (fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, fslno, fslnosub, fdate, fapplydate, fapplyyear,
             faccountid, fgaccountid, fcsaccountid, fccid, fdescription, fdocamt, fdebit, fcredit, fpost,
             fcuserid, fcuserdate, fmuserid, fmuserdate)
        values
            (p_pstrcoid, v_fyear, p_strbrid, p_strdoctype, p_strdocno, v_doctypeno, p_intslno, v_slnosub, p_dtpdate, p_dtpdate, v_fyear::smallint,
             p_strcsaccountid, v_gaccountid, p_strcsaccountid, '', coalesce(p_strdescription, ''),
             coalesce(p_numdebit, 0) - coalesce(p_numcredit, 0),
             coalesce(p_numdebit, 0), coalesce(p_numcredit, 0), false,
             case when v_modify then p_strcuserid else p_pstruserid end,
             case when v_modify then p_dtpcuserdate else coalesce(p_dtpserverdate, now()) end,
             case when v_modify then p_pstruserid else null end,
             case when v_modify then coalesce(p_dtpserverdate, now()) else null end);

        insert into dbo.tblcsbg
            (fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, fslno, fslno_sub, fdate, fcheckin, fapplydate, fapplyyear,
             faccountid, fgaccountid, fcsaccountid, fgcs, fccid, fdescription, fdebit, fcredit, fpost,
             fcuserid, fcuserdate, fmuserid, fmuserdate)
        values
            (p_pstrcoid, v_fyear, p_strbrid, p_strdoctype, p_strdocno, v_doctypeno, p_intslno, v_slnosub, p_dtpdate, p_dtpdate, p_dtpdate, v_fyear::smallint,
             p_strcsaccountid, v_gaccountid, p_strcsaccountid, v_gcs, '', coalesce(p_strdescription, ''),
             coalesce(p_numdebit, 0), coalesce(p_numcredit, 0), false,
             left(case when v_modify then p_strcuserid else p_pstruserid end, 20),
             case when v_modify then p_dtpcuserdate else coalesce(p_dtpserverdate, now()) end,
             left(case when v_modify then p_pstruserid else null end, 20),
             case when v_modify then coalesce(p_dtpserverdate, now()) else null end);

    elsif p_strmode = 'D1' then

        -- one line, by its line number; the other lines are not touched
        delete from dbo.tblarap
         where fcoid = p_pstrcoid
           and fdoctype = p_strdoctype
           and fcsaccountid = p_strcsaccountid
           and fslno = p_intslno;

        delete from dbo.tblcsbg
         where fcoid = p_pstrcoid
           and fdoctype = p_strdoctype
           and fcsaccountid = p_strcsaccountid
           and fslno = p_intslno;

    elsif p_strmode = 'D' then

        delete from dbo.tblarap
         where fcoid = p_pstrcoid
           and fdoctype = p_strdoctype
           and fcsaccountid = p_strcsaccountid;

        delete from dbo.tblcsbg
         where fcoid = p_pstrcoid
           and fdoctype = p_strdoctype
           and fcsaccountid = p_strcsaccountid;

    elsif p_strmode = 'T' then

        update dbo.tblarap
           set fpost = true
         where fcoid = p_pstrcoid
           and fdoctype = p_strdoctype
           and fcsaccountid = p_strcsaccountid;

        update dbo.tblcsbg
           set fpost = true
         where fcoid = p_pstrcoid
           and fdoctype = p_strdoctype
           and fcsaccountid = p_strcsaccountid;

    end if;

end;
$body$;
