CREATE OR REPLACE FUNCTION dbo.fillfindocprint(p_pstrcoid character varying)
RETURNS TABLE(fdoctype character varying, fdocname character varying)
LANGUAGE plpgsql
AS $function$
BEGIN
    RETURN QUERY
        SELECT t.fdoctype,
               t.fdocname
          FROM dbo.tbldocument t
         WHERE t.fcoid = p_pstrcoid
           AND t.fmoduleid = 'FIN'
         ORDER BY t.fpositionno, t.fdocname;
END;
$function$;