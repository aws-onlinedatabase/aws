/** Interpretation bands from the JPI workbook. Bands are contiguous, so no value falls between them. */
type Band = readonly [upTo: number, label: string];
const pick = (v: number, b: readonly Band[]) => b.find(([hi]) => v <= hi)![1];
const I = Infinity;
export const tempBand = (v: number) => pick(v, [[9.99, 'Very cold'], [19, 'Cool'], [27, 'Mild'], [33, 'Warm'], [37, 'Hot'], [I, 'Extremely hot']]);
export const rhBand = (v: number) => pick(v, [[30, 'Very dry'], [50, 'Dry'], [70, 'Moderate'], [85, 'Humid'], [I, 'Near saturation']]);
export const solarBand = (v: number) => pick(v, [[200, 'Very low'], [500, 'Low'], [800, 'Moderate'], [1000, 'High'], [I, 'Very high']]);
export const vwcBand = (v: number) => pick(v, [[9.99, 'Very dry'], [20, 'Dry'], [40, 'Moderate'], [60, 'Optimal'], [80, 'Wet'], [I, 'Saturated']]);
export const ecBand = (v: number) => pick(v, [[1.99, 'Non-saline'], [4, 'Slightly saline'], [8, 'Moderately saline'], [16, 'Strongly saline'], [I, 'Very strongly saline']]);
export const windBand = (v: number) => pick(v, [[5, 'Calm to light air'], [19, 'Light to gentle breeze'], [38, 'Moderate to fresh breeze'], [61, 'Strong breeze to near gale'], [88, 'Gale'], [117, 'Storm'], [I, 'Hurricane force']]);
/** PAGASA color-coded rainfall warning, on a one-hour total. */
/** Words for the rain of one hour */
export const rainName = (mm: number) => (mm > 30 ? 'Torrential rain' : mm >= 15 ? 'Intense rain' : mm >= 7.5 ? 'Heavy rain' : mm >= 2.5 ? 'Moderate rain' : mm > 0 ? 'Light rain' : 'No rain');
export const rainWarning = (mm1h: number) => (mm1h >= 30 ? 'Red' : mm1h >= 15 ? 'Orange' : mm1h >= 7.5 ? 'Yellow' : null);
/** PAGASA heat index classes. */
export const heatBand = (v: number) => pick(v, [[26.99, 'Not hazardous'], [32.99, 'Caution'], [41.99, 'Extreme caution'], [51.99, 'Danger'], [I, 'Extreme danger']]);

/** Rothfusz heat index in °C. Below 27 °C or 40 % RH the regression does not apply. */
export function heatIndex(t: number, r: number): number {
  if (t < 27 || r < 40) return t;
  return -8.78469475556 + 1.61139411 * t + 2.33854883889 * r - 0.14611605 * t * r - 0.012308094 * t * t
    - 0.0164248277778 * r * r + 0.002211732 * t * t * r + 0.00072546 * t * r * r - 0.000003582 * t * t * r * r;
}
const PTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
export const compass = (deg: number) => PTS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
