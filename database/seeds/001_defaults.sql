-- Default site settings. Safe to run many times (never overwrites the founder's edits).
-- Contact details are empty on purpose: the founder adds them in the CMS later,
-- and the contact buttons stay hidden until they exist.
-- Sinhala and Tamil names are left empty for the founder to fill in (we do not guess translations).
INSERT INTO site_settings (key, value) VALUES
  ('contact', '{"whatsapp": null, "email": null, "telegram": null, "phone": null}'::jsonb),
  ('site',    '{"name": {"en": "Abhayadhana Yathra", "si": "", "ta": ""}, "tagline": {"en": "", "si": "", "ta": ""}, "about": {"en": "", "si": "", "ta": ""}}'::jsonb)
ON CONFLICT (key) DO NOTHING;
