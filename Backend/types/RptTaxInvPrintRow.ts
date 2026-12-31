/** Row returned by dbo.sp_rpttaxinvprint (pg returns column names in lower case). */
export interface SpRptTaxInvPrintRow {
  fcoid: string;
  fyear: string;
  fbrid: string;
  fdoctype: string;
  fdocno: string;
  fslno: number;
  fintdocno: number | null;
  fdate: string;
  finvdatetime: string;
  fpaymentterms: string | null;
  freference: string | null;
  fqtnno: string | null;
  fitemdescription: string | null;
  funit: string | null;
  fqty: string | null;
  fvatper: string;
  fitemvatamt: string;
  funitprice: string | null;
  ftotalprice: string;
  fvatamt: string;
  fsubtotamt: string;
  fnetdocamtwovat: string;
  finvamtinclvat: string;
  fnetamt: string;
  fnetamtinvat: string;
  fnote: string | null;

  // buyer
  faccountname: string | null;
  faccountname_a: string | null;
  faddress1: string | null;
  fvatno: string | null;
  fcustbuildingno: string | null;
  fcuststreetname: string | null;
  fcustdistrict: string | null;
  fcustcity: string | null;
  fcustpostalcode: string | null;
  fcustadditionalno: string | null;
  fcustcrno: string | null;
  fcustbuildingno_a: string | null;
  fcuststreetname_a: string | null;
  fcustdistrict_a: string | null;
  fcustcity_a: string | null;
  fcustpostalcode_a: string | null;
  fcustadditionalno_a: string | null;
  fcustcrno_a: string | null;
  fcustcountryid: string | null;
  fcustcountryname: string | null;
  fcustcountryname_a: string | null;

  // seller / company
  fconame: string | null;
  fconame_a: string | null;
  fbuildingno: string | null;
  fstreetname: string | null;
  fdistrict: string | null;
  fcity: string | null;
  fpostalcode: string | null;
  fadditionalno: string | null;
  fcrno: string | null;
  fbuildingno_a: string | null;
  fstreetname_a: string | null;
  fdistrict_a: string | null;
  fcity_a: string | null;
  fpostalcode_a: string | null;
  fadditionalno_a: string | null;
  fcrno_a: string | null;
  fcovatno: string | null;
  fcovatno_a: string | null;
  fbrname: string | null;
  fcountry: string | null;
  fcountry_a: string | null;
  fbankname: string | null;
  fbankbranch: string | null;
  fbankaccountno: string | null;
  fibanno: string | null;
  fswiftcode: string | null;
  fbeneficiayname: string | null;
  fcoaddress1: string | null;
  fcoaddress1_a: string | null;

  ftaxableamt: string;
  ftourismlicenseno: string | null;
  ftourismlicenseno_a: string | null;
  fcategory: string | null;
  fcategory_a: string | null;

  /** QR text built by dbo.getqrdetails */
  finvqrdetails: string | null;
}

export interface SpRptTaxInvPrintParams {
  fCoID: string;
  fBrID: string;
  fDocType: string;
  fDocNo: string;
}