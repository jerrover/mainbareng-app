export function getCostPerPlayer(totalCost: number, slots: number) {
  return Math.round(totalCost / Math.max(slots, 1));
}

export function formatSessionPrice(totalCost: number | null | undefined, slots: number) {
  if (totalCost == null || totalCost <= 0) return { isFree: true, label: 'Gratis' };

  const perPlayer = getCostPerPlayer(totalCost, slots);
  const amount = perPlayer >= 1000 && perPlayer % 1000 === 0
    ? `${perPlayer / 1000}k`
    : perPlayer.toLocaleString('id-ID');

  return { isFree: false, label: `IDR ${amount}` };
}
