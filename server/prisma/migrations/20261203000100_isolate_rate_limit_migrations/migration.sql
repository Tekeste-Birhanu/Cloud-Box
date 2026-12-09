CREATE SCHEMA IF NOT EXISTS rate_limit_meta;

DO $$
BEGIN
  IF to_regclass('public.migrations') IS NOT NULL
     AND to_regclass('rate_limit_meta.migrations') IS NULL THEN
    IF EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'migrations'
        AND column_name = 'hash'
    ) THEN
      ALTER TABLE public.migrations SET SCHEMA rate_limit_meta;
    ELSE
      RAISE EXCEPTION 'public.migrations exists but does not match the rate-limit migration ledger';
    END IF;
  END IF;
END $$;
