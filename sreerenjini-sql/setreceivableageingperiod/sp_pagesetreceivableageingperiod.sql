-- PROCEDURE: dbo.sp_pagesetreceivableageingperiod
-- Screen: Set Receivable Ageing Period (menu 9104). Port of the old SP_frmAgeingPeriod.
-- Table: dbo.tblageingperiod (key: fcoid, fmoduleid, fageingmode, frptcolumnid). fageingof is not touched.
--
-- Modes
--   G  get the rows of a Module + Ageing Mode ('Month' / 'Days')
--   S  insert one row
--   M  modify one row (p_original_frptcolumnid = the row it was)
--   D  delete one row (p_original_frptcolumnid)
--
-- p_dtpserverdate: the time written on the rows (the page gets it from GET /datetime/server-date);
-- NULL = the procedure's own now().

CREATE OR REPLACE PROCEDURE dbo.sp_pagesetreceivableageingperiod(
    IN p_strmode character varying,
    IN p_pstrcoid character varying,
    IN p_strmoduleid character varying,
    IN p_strageingmode character varying,
    IN p_intrptcolumnid smallint DEFAULT 0,
    IN p_intfrom smallint DEFAULT 0,
    IN p_intto smallint DEFAULT 0,
    IN p_original_frptcolumnid smallint DEFAULT 0,
    IN p_pstruserid character varying DEFAULT NULL::character varying,
    IN p_dtpserverdate timestamp without time zone DEFAULT NULL::timestamp without time zone,
    IN p_result_cursor refcursor DEFAULT 'cur_setreceivableageingperiod'::refcursor)
 LANGUAGE plpgsql
AS $procedure$
BEGIN

    /* =====================================================
       MODE G - GET
    ===================================================== */

    IF p_strmode = 'G' THEN

        OPEN p_result_cursor FOR
            SELECT
                frptcolumnid,
                ffrom,
                fto
            FROM dbo.tblageingperiod
            WHERE fcoid = p_pstrcoid
              AND fmoduleid = p_strmoduleid
              AND fageingmode = p_strageingmode
            ORDER BY frptcolumnid;

    END IF;

    /* =====================================================
       MODE S - SAVE (insert one row)
    ===================================================== */

    IF p_strmode = 'S' THEN

        INSERT INTO dbo.tblageingperiod (
            fcoid,
            fmoduleid,
            fageingmode,
            frptcolumnid,
            ffrom,
            fto,
            fcuserid,
            fcuserdate
        )
        VALUES (
            p_pstrcoid,
            p_strmoduleid,
            p_strageingmode,
            p_intrptcolumnid,
            p_intfrom,
            p_intto,
            p_pstruserid,
            COALESCE(p_dtpserverdate, now()::timestamp)
        );

    END IF;

    /* =====================================================
       MODE M - MODIFY (one row)
    ===================================================== */

    IF p_strmode = 'M' THEN

        UPDATE dbo.tblageingperiod
        SET frptcolumnid = p_intrptcolumnid,
            ffrom = p_intfrom,
            fto = p_intto,
            fmuserid = p_pstruserid,
            fmuserdate = COALESCE(p_dtpserverdate, now()::timestamp)
        WHERE fcoid = p_pstrcoid
          AND fmoduleid = p_strmoduleid
          AND fageingmode = p_strageingmode
          AND frptcolumnid = p_original_frptcolumnid;

    END IF;

    /* =====================================================
       MODE D - DELETE (one row)
    ===================================================== */

    IF p_strmode = 'D' THEN

        DELETE FROM dbo.tblageingperiod
        WHERE fcoid = p_pstrcoid
          AND fmoduleid = p_strmoduleid
          AND fageingmode = p_strageingmode
          AND frptcolumnid = p_original_frptcolumnid;

    END IF;

END;
$procedure$;
