-- Proposed private checkpoint for the resumable CDO refresh.
-- Installation requires separate authorization. No client policies are granted.
CREATE TABLE public.cdo_refresh_checkpoints (
  provider text PRIMARY KEY CHECK (provider = 'cdo_mx'),
  revision bigint NOT NULL CHECK (revision >= 1),
  ciphertext text NOT NULL CHECK (char_length(ciphertext) <= 3000000),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.cdo_refresh_checkpoints ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.cdo_refresh_checkpoints FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.cdo_refresh_checkpoints TO service_role;
