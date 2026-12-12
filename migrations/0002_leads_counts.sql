-- migrations/0002_leads_counts.sql
CREATE TABLE vendor_leads (
  phone           TEXT PRIMARY KEY CHECK (length(phone) = 13 AND phone NOT GLOB '*[^0-9]*'),
  consented_at    INTEGER NOT NULL DEFAULT (unixepoch()),
  consent_version TEXT NOT NULL
);

CREATE TABLE daily_counts (
  day    TEXT NOT NULL,
  metric TEXT NOT NULL CHECK (metric IN
         ('card_created','buyer_opened','buyer_responded','delivered','growth_click')),
  count  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, metric)
);
