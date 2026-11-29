/** Map coordinates in the pilot's heading frame: right and down on screen. */
export function headingUpPoint(dx: number, dz: number, headingDeg: number): { x: number; y: number } {
  const h = headingDeg * Math.PI / 180, cos = Math.cos(h), sin = Math.sin(h);
  return { x: dx * cos + dz * sin, y: -dx * sin + dz * cos };
}


// Round through north rather than displaying a misleading 360 degrees.
export function compassHeading(heading: number): { degrees: number; label: string } {
  const normalized = ((heading % 360) + 360) % 360;
  const degrees = Math.round(normalized) % 360;
  const label = ["N","NE","E","SE","S","SW","W","NW"][Math.round(normalized / 45) % 8];
  return { degrees, label };
}
