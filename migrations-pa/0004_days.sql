-- One summary row per station and day, so that pages and reports do not read every 15-minute reading.
CREATE TABLE days (station_id TEXT NOT NULL, day TEXT NOT NULL, n INTEGER, temp REAL, tmin REAL, tmax REAL, rain_atmos REAL, rain_ecrn REAL, rh REAL, rhmin REAL, press REAL, pmin REAL, solar REAL, smax REAL, wspd REAL, gust REAL, wn INTEGER, wx REAL, wy REAL, vwc REAL, sat_ec REAL, stemp REAL, vpd REAL, hi REAL, batt REAL, signal REAL, tilt REAL, ltg REAL, et0 REAL, dark INTEGER, PRIMARY KEY (station_id, day)) WITHOUT ROWID;
INSERT OR REPLACE INTO days (station_id, day, n, temp, tmin, tmax, rain_atmos, rain_ecrn, rh, rhmin, press, pmin, solar, smax, wspd, gust, wn, wx, wy, vwc, sat_ec, stemp, vpd, hi, batt, signal, tilt, ltg, et0, dark)
 SELECT station_id, date(ts+28800,'unixepoch') d, COUNT(*), AVG(temp), MIN(COALESCE(tmin,temp)), MAX(COALESCE(tmax,temp)),
  SUM(rain_atmos), SUM(rain_ecrn), AVG(rh), MIN(rh), AVG(press), MIN(press), AVG(solar), MAX(solar),
  AVG(wspd), MAX(gust), COUNT(wdir), SUM(sin(radians(wdir))), SUM(cos(radians(wdir))),
  AVG(vwc), AVG(sat_ec), AVG(stemp), AVG(vpd), MAX(CASE WHEN temp>=27 AND rh>=40 THEN -8.78469475556+1.61139411*temp+2.33854883889*rh-0.14611605*temp*rh-0.012308094*temp*temp-0.0164248277778*rh*rh+0.002211732*temp*temp*rh+0.00072546*temp*rh*rh-0.000003582*temp*temp*rh*rh ELSE temp END),
  MIN(batt), AVG(signal), AVG(tilt), SUM(ltg), SUM(et0),
  SUM(CASE WHEN solar<=1 AND CAST(strftime('%H',ts+28800,'unixepoch') AS INTEGER) BETWEEN 9 AND 14 THEN 1 ELSE 0 END)
 FROM readings GROUP BY station_id, d;
