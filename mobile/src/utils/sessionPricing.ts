export function getCostPerPlayer(totalCost: number, slots: number) {
  return Math.round(totalCost / Math.max(slots, 1));
}

export function formatPriceK(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return 'Gratis';
  if (amount < 100) return `Rp ${Math.round(amount)}`;

  const compact = Number((amount / 1000).toFixed(2));
  return `${compact}K`;
}

export function formatSessionPrice(totalCost: number | null | undefined, slots: number) {
  if (totalCost == null || totalCost <= 0) return { isFree: true, label: 'Gratis' };

  const perPlayer = getCostPerPlayer(totalCost, slots);
  return { isFree: false, label: formatPriceK(perPlayer) };
}
