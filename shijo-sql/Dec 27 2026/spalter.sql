ALTER TABLE dbo.tblinvoice
    ALTER COLUMN fcuserdate TYPE timestamp without time zone USING fcuserdate::timestamp,
    ALTER COLUMN fmuserdate TYPE timestamp without time zone USING fmuserdate::timestamp;


ALTER TABLE dbo.tblinvoice 
ADD COLUMN fbussinesstype character varying(3);

