-- The address on a company's own board that a listing was read from, used as the
-- posting link. Null for a listing read any other way.

ALTER TABLE listing ADD COLUMN company_board_url TEXT;
