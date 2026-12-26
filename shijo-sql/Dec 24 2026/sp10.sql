
update dbo.tblmenu set fmenuid='110118' where fmenuid='110117';
update dbo.tblmenu set fmenuid ='110117' where fmenuid ='110116';
update dbo.tblmenu set fmenuid ='110116' where fmenuid ='110115';

insert into dbo.tblmenu(fmenuid,fmenuname,fmenucaption,fmenubuttons,fdeveloper)values('110115','mnuCSBeginningBalanceList','C/S Beginning Balance List','OA','Sreerenjini');


ALTER TABLE dbo.tblfintrans
ADD COLUMN fcopyfromdocno character varying(14);

ALTER TABLE dbo.tblinvoice
ADD COLUMN fdivid character varying(4);