/**
 * Menghasilkan label format singkat (mis. 1V1, 2V2, ROTASI 6, TRIO, 5-MAN, 5V5)
 * secara konsisten dengan preset kuota pada CreateSessionScreen.
 */
export function getFormatLabel(activityType: string = '', maxSlots: number = 10): string {
  const act = activityType.toLowerCase();
  const slots = Math.max(2, Math.round(maxSlots || 10));

  if (act.includes('badminton')) {
    if (slots <= 2) return '1V1';
    if (slots === 4) return '2V2';
    return `ROTASI ${slots}`;
  }

  if (act.includes('basket')) {
    if (slots <= 4) return '2V2';
    if (slots <= 6) return '3V3';
    if (slots <= 8) return '4V4';
    if (slots <= 10) return '5V5';
    return `ROTASI ${slots}`;
  }

  if (act.includes('mlbb') || act.includes('mobile legend') || act.includes('valorant')) {
    if (slots === 3) return 'TRIO';
    if (slots === 5) return '5-MAN';
    if (slots === 10) return '5V5';
    if (slots >= 4 && slots % 2 === 0) return `${slots / 2}V${slots / 2}`;
    return `${slots}P`;
  }

  if (slots <= 2) return '1V1';
  if (slots % 2 === 0) return `${slots / 2}V${slots / 2}`;
  return `${slots}P`;
}
