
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

