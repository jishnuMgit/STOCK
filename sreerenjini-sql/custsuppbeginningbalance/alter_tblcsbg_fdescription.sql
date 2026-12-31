-- Customer/Supplier Beginning Balance: Description is 60 characters
-- (tblarap stays 250: other documents use it too)
alter table dbo.tblcsbg alter column fdescription type varchar(60);
