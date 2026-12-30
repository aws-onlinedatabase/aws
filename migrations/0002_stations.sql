INSERT INTO stations (id, name, protected_area, office, installed_on, subscription_ends) VALUES
 ('z6-29571', 'Lidlidda-Banayoyo', 'Lidlidda-Banayoyo Protected Landscape', 'PENRO Ilocos Sur', '2025-08-26', '2028-09-25');
INSERT INTO stations (id, name, protected_area, office, location, elevation_m, installed_on, background) VALUES
 ('z6-39602', 'Bessang Pass', 'Bessang Pass Natural Monument Landmark', 'CENRO Tagudin, PENRO Ilocos Sur', 'Sitio Bessang, Brgy. Malaya, Cervantes, Ilocos Sur', 1525, '2025-08-27',
 'The Automated Weather Station (AWS) at Sitio Bessang, Barangay Malaya, Cervantes occupies approximately nine (9) square meters and provides continuous monitoring of key environmental parameters, including air temperature, relative humidity, rainfall, wind speed and direction, atmospheric pressure, and solar radiation. The AWS was installed on August 27, 2025 within the Multiple Use Zone of BPNML at Brgy. Malaya, Cervantes, Ilocos Sur.');
INSERT INTO instruments (station_id, name, purpose, location, installed_on, status)
SELECT s.id, i.column1, i.column2, s.location, s.installed_on, 'Operational' FROM stations s, (VALUES
 ('ATMOS 41 G2 All-in-one Weather Station', 'Measures solar radiation, rainfall, lightning, wind, air temperature, relative humidity and atmospheric pressure.'),
 ('ECRN-100 Rain Gauge', 'Double-spoon tipping bucket that measures rainfall. Serves as a check on the ATMOS 41 G2 rain sensor.'),
 ('TEROS 12 Soil Sensor', 'Measures soil moisture (volumetric water content), soil temperature and electrical conductivity.'),
 ('ZL6 Data Logger', 'Records all sensors every 15 minutes and uploads the data to ZENTRA Cloud by cellular network.')) i;
