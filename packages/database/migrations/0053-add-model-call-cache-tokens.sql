-- What Anthropic's prompt cache stored and gave back for a call. input_tokens
-- holds only what was neither. Null for a call from before these columns, and
-- for one to TypeSafe.

ALTER TABLE model_call ADD COLUMN cache_write_tokens INTEGER;
ALTER TABLE model_call ADD COLUMN cache_read_tokens INTEGER;
