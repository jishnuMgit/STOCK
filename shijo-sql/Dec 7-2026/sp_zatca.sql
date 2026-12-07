CREATE OR REPLACE FUNCTION dbo.filllookupzatcastockparam(
	p_pstrcoid character varying)
    RETURNS TABLE(fpid character varying, fpname character varying) 
    LANGUAGE 'plpgsql'
    COST 100
    VOLATILE PARALLEL UNSAFE
    ROWS 1000

AS $BODY$
begin
    return query
    select
        s.fdoctype as fpid,
        s.fdocname as fpname
    from dbo.tbldocument s
    where s.fcoid = p_pstrcoid
      and s.fzatca = true
    order by s.fpositionno;
end;
$BODY$;

ALTER FUNCTION dbo.filllookupzatcastockparam(character varying)
    OWNER TO postgres;

