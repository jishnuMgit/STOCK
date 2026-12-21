-- PROCEDURE: dbo.sp_rptcustbalance(character varying, smallint, character varying, character varying, character varying, refcursor)

-- DROP PROCEDURE IF EXISTS dbo.sp_rptcustbalance(character varying, smallint, character varying, character varying, character varying, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_rptcustbalance(
	IN p_gstrcoid character varying,
	IN p_rdaccount smallint,
	IN p_strgroupid character varying DEFAULT NULL::character varying,
	IN p_straccountid character varying DEFAULT NULL::character varying,
	IN p_strasondate character varying DEFAULT NULL::character varying,
	INOUT p_result refcursor DEFAULT 'rptcustbalance_cursor'::refcursor)
LANGUAGE 'plpgsql'
AS $BODY$
BEGIN

    OPEN p_result FOR

    WITH cust_balance AS
    (
        SELECT
            a.fcoid,
            a.faccountid,
            MAX(a.fdate) AS fdate,
            SUM(
                COALESCE(a.fdebit, 0) -
                COALESCE(a.fcredit, 0)
            ) AS fdrcr
        FROM dbo.tblarap a
        WHERE
            a.fcoid = p_gstrcoid

            AND
            (
                (
                    p_rdaccount = 0
                    AND a.faccountid = p_straccountid
                )

                OR

                (
                    p_rdaccount = 1
                    AND dbo.getparentaccountid(
                        p_gstrcoid,
                        a.faccountid
                    ) = p_strgroupid
                )

                OR

                (
                    p_rdaccount NOT IN (0, 1)
                    AND dbo.isarap(
                        p_gstrcoid,
                        a.faccountid
                    ) = 1
                )
            )

            AND a.fdate::date <= TO_DATE(
                p_strasondate,
                'DD/MM/YYYY'
            )

        GROUP BY
            a.fcoid,
            a.faccountid

        HAVING
            SUM(
                COALESCE(a.fdebit, 0) -
                COALESCE(a.fcredit, 0)
            ) <> 0
    )

    SELECT
        a.fcoid,
        a.faccountid,
        a.fdate,
        a.fdrcr,
        b.faccountname,
        b.ffax,
        b.fcity || ' , ' ||
        b.fstreetname || ' , Building # ' ||
        b.fbuildingno || ' , P O Box # ' ||
        b.fpostalcode AS faddress1

    FROM cust_balance a

    LEFT JOIN dbo.tblaccount b
        ON a.fcoid = b.fcoid
        AND a.faccountid = b.faccountid

    LEFT JOIN dbo.tblcustcountry c
        ON a.fcoid = c.fcoid
        AND a.faccountid = b.faccountid
        AND b.fcustcountryid = c.fcustcountryid

    ORDER BY
        a.faccountid;

END;
$BODY$;
ALTER PROCEDURE dbo.sp_rptcustbalance(character varying, smallint, character varying, character varying, character varying, refcursor)
    OWNER TO postgres;

