-- The central database keeps accounts and the list of protected areas. Each area has its own database (see migrations-pa).
CREATE TABLE protected_areas (code TEXT PRIMARY KEY, name TEXT NOT NULL);
ALTER TABLE users ADD COLUMN pa TEXT REFERENCES protected_areas(code);
INSERT INTO protected_areas (code, name) VALUES
 ('LBPL', 'Lidlidda-Banayoyo Protected Landscape'), ('TPPL', 'Tirad Pass Protected Landscape'), ('BPNML', 'Bessang Pass Natural Monument Landmark'), ('SPL', 'SPL');
