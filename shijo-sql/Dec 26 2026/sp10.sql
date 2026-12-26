DROP TABLE IF EXISTS dbo.tblinvoice;

CREATE TABLE IF NOT EXISTS dbo.tblinvoice
(
    fcoid character varying(3) COLLATE pg_catalog."default" NOT NULL,
    fyear character varying(4) COLLATE pg_catalog."default" NOT NULL,
    fbrid character varying(3) COLLATE pg_catalog."default" NOT NULL,
    fdoctype character varying(5) COLLATE pg_catalog."default" NOT NULL,
    fdocno character varying(14) COLLATE pg_catalog."default" NOT NULL,
    fslno smallint NOT NULL,
    fdoctypeno character varying(20) COLLATE pg_catalog."default",
    fdate date,
    fcustomerid character varying(12) COLLATE pg_catalog."default",
    freference character varying(40) COLLATE pg_catalog."default",
    fpaymentterms character varying(100) COLLATE pg_catalog."default",
    fdescription character varying(500) COLLATE pg_catalog."default",
    funit character varying(8) COLLATE pg_catalog."default",
    fvatslab character varying(2) COLLATE pg_catalog."default",
    famtexvat numeric(18,2),
    fvatper numeric(18,2) DEFAULT 0,
    fvatamt numeric(18,2) DEFAULT 0,
    famtinvat numeric(18,2) DEFAULT 0,
    ftotamtexvat numeric(18,2),
    ftotvatamt numeric(18,2),
    ftotamtinvat numeric(18,2),
    fdiscamt numeric(18,2) DEFAULT 0,
    fnote character varying(300) COLLATE pg_catalog."default",
    fcuserid character varying(30) COLLATE pg_catalog."default",
    fcuserdate date,
    fmuserid character varying(30) COLLATE pg_catalog."default",
    fmuserdate date,
    ftotntamt numeric(18,2) DEFAULT 0,
    ftotzamt numeric(18,2) DEFAULT 0,
    ftotsamt numeric(18,2) DEFAULT 0,
    fdiscamtexvat numeric(18,2),
    fdiscamtvat numeric(18,2),
    fzatcacleared boolean DEFAULT false,
    CONSTRAINT pk_tblinvoice PRIMARY KEY (fcoid, fyear, fbrid, fdoctype, fdocno, fslno)
)

TABLESPACE pg_default;

ALTER TABLE IF EXISTS dbo.tblinvoice
    OWNER to postgres;