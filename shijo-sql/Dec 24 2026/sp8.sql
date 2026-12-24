-- Table: dbo.tbluseraudit

DROP TABLE IF EXISTS dbo.tbluseraudit;

CREATE TABLE IF NOT EXISTS dbo.tbluseraudit
(
    id bigint NOT NULL GENERATED ALWAYS AS IDENTITY ( INCREMENT 1 START 1 MINVALUE 1 MAXVALUE 9223372036854775807 CACHE 1 ),
    fcoid character varying(3) COLLATE pg_catalog."default",
    fyear character varying(4) COLLATE pg_catalog."default",
    fbrid character varying(3) COLLATE pg_catalog."default",
    fdoctype character varying(5) COLLATE pg_catalog."default",
    fdoctypeno character varying(20) COLLATE pg_catalog."default",
    fscreenname character varying(60) COLLATE pg_catalog."default",
    faction character varying(2) COLLATE pg_catalog."default",
    fnote character varying(2000) COLLATE pg_catalog."default",
    fcuserid character varying(30) COLLATE pg_catalog."default",
    fcuserdate timestamp without time zone,
    CONSTRAINT pk_tbluseraudit PRIMARY KEY (id)
)

TABLESPACE pg_default;

ALTER TABLE IF EXISTS dbo.tbluseraudit
    OWNER to postgres;