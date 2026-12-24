
 DROP PROCEDURE IF EXISTS dbo.sp_pageyear(character varying, character varying, character varying, character varying, character varying, timestamp without time zone, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_pageyear(
	IN p_strmode character varying,
	IN p_pstrcoid character varying,
	IN p_strbrid character varying DEFAULT NULL::character varying,
	IN p_stryear character varying DEFAULT '0000'::character varying,
	IN p_pstruserid character varying DEFAULT NULL::character varying,
	IN p_dtpserverdate timestamp without time zone DEFAULT NULL::timestamp without time zone,
	INOUT p_result_cursor refcursor DEFAULT 'cur_year'::refcursor)
LANGUAGE 'plpgsql'
AS $BODY$
BEGIN

    IF p_strmode = 'G' THEN

        OPEN p_result_cursor FOR
            SELECT
                y.fbrid,
                y.fyear
            FROM dbo.tblyear y
            WHERE y.fcoid = p_pstrcoid
              AND y.fyearclosestatus = 'Open'
            ORDER BY y.fbrid, y.fyear;

    ELSIF p_strmode = 'S' THEN

        IF EXISTS (
            SELECT 1
            FROM dbo.tblyear
            WHERE fcoid = p_pstrcoid
              AND fyear = p_stryear
              AND fbrid = p_strbrid
        ) THEN

            UPDATE dbo.tblyear
            SET fyearclosestatus = 'Open',
                fyearclosestatusid = 'O',
                fmuserid = p_pstruserid,
                fmuserdate = COALESCE(
                    p_dtpserverdate,
                    NOW()
                )
            WHERE fcoid = p_pstrcoid
              AND fyear = p_stryear
              AND fbrid = p_strbrid;

        ELSE

            INSERT INTO dbo.tblyear
            (
                fcoid,
                fyear,
                fbrid,
                fyearclosestatus,
                fyearclosestatusid,
                fcuserid,
                fcuserdate
            )
            VALUES
            (
                p_pstrcoid,
                p_stryear,
                p_strbrid,
                'Open',
                'O',
                p_pstruserid,
                COALESCE(
                    p_dtpserverdate,
                    NOW()
                )
            );

        END IF;

    ELSIF p_strmode = 'D' THEN

        DELETE FROM dbo.tblyear
        WHERE fcoid = p_pstrcoid
          AND fbrid = p_strbrid
          AND fyear = p_stryear
          AND fyearclosestatus = 'Open';

    END IF;

END;
$BODY$;
ALTER PROCEDURE dbo.sp_pageyear(character varying, character varying, character varying, character varying, character varying, timestamp without time zone, refcursor)
    OWNER TO postgres;

