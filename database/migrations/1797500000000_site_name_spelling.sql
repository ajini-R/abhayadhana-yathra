-- Up Migration
-- The organisation's English name is spelled "Abaya Dhana Yathra" (as on its Facebook page).
-- Update the saved site name ONLY if it is still the old default spelling,
-- so a name the admin typed in Settings is never overwritten.
UPDATE site_settings
   SET value = jsonb_set(value, '{name,en}', '"Abaya Dhana Yathra"')
 WHERE key = 'site' AND value->'name'->>'en' = 'Abhayadhana Yathra';

-- Down Migration
UPDATE site_settings
   SET value = jsonb_set(value, '{name,en}', '"Abhayadhana Yathra"')
 WHERE key = 'site' AND value->'name'->>'en' = 'Abaya Dhana Yathra';
