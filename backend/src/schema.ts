export const schemaSql = `
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  password_hash text,
  email_verified boolean NOT NULL DEFAULT false,
  verification_code_hash text,
  verification_expires_at timestamptz,
  reset_code_hash text,
  reset_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS exchanges (
  id uuid PRIMARY KEY,
  code varchar(8) NOT NULL UNIQUE,
  name varchar(80) NOT NULL,
  organizer_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  budget_min numeric(12,2) NOT NULL CHECK (budget_min > 0),
  budget_max numeric(12,2) NOT NULL CHECK (budget_max >= budget_min),
  currency varchar(3) NOT NULL CHECK (currency IN ('INR', 'USD', 'EUR', 'GBP')),
  exchange_date date NOT NULL,
  deadline date NOT NULL CHECK (deadline <= exchange_date),
  description varchar(500) NOT NULL DEFAULT '',
  city varchar(100) NOT NULL,
  participant_limit integer NOT NULL CHECK (participant_limit BETWEEN 2 AND 30),
  status varchar(10) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED', 'DRAWN')),
  draw_version integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS participants (
  exchange_id uuid NOT NULL REFERENCES exchanges(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  city varchar(100) NOT NULL DEFAULT '',
  country varchar(100) NOT NULL DEFAULT '',
  exclusions uuid[] NOT NULL DEFAULT '{}',
  wishlist jsonb NOT NULL DEFAULT '[]'::jsonb,
  preferences varchar(1000) NOT NULL DEFAULT '',
  note varchar(1000) NOT NULL DEFAULT '',
  joined_at timestamptz NOT NULL DEFAULT now(),
  revealed_at timestamptz,
  PRIMARY KEY (exchange_id, user_id)
);

CREATE TABLE IF NOT EXISTS assignments (
  exchange_id uuid NOT NULL REFERENCES exchanges(id) ON DELETE CASCADE,
  giver_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  draw_version integer NOT NULL,
  revealed_at timestamptz,
  PRIMARY KEY (exchange_id, giver_id),
  UNIQUE (exchange_id, recipient_id),
  CHECK (giver_id <> recipient_id)
);

CREATE INDEX IF NOT EXISTS participants_by_user ON participants (user_id, joined_at DESC);
CREATE INDEX IF NOT EXISTS assignments_by_recipient ON assignments (exchange_id, recipient_id);
`
<<<<<<< HEAD

=======
>>>>>>> 091faa7b914e6a30230e6117b2370cdff92f8e27
