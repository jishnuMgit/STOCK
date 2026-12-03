 DROP TABLE IF EXISTS dbo.tblvatslab;

CREATE TABLE IF NOT EXISTS dbo.tblvatslab
(
    fcoid character varying(3) COLLATE pg_catalog."default" NOT NULL,
    fvatslab character varying(2) COLLATE pg_catalog."default" NOT NULL,
	fVATDescription character varying(30),
    fvatper numeric(18,2),
    fpositionno smallint DEFAULT 0,
    CONSTRAINT pk_tblvatslab PRIMARY KEY (fcoid, fvatslab)
)

TABLESPACE pg_default;

ALTER TABLE IF EXISTS dbo.tblvatslab
    OWNER to postgres;


	insert into dbo.tblvatslab (fcoid, fvatslab,fVATDescription, fvatper, fpositionno)
values
('01', 'NT','Non Taxable', 0.00, 1),
('01', 'S','Standard Taxable', 15.00, 3),
('01', 'Z','Zero Taxable', 0.00, 2);