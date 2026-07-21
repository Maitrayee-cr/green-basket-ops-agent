export type ReorderInput = {
  stockMilli: number;
  configuredReorderMilli: number;
  soldMilli: number;
  windowDays?: number;
  leadTimeDays?: number;
  targetCoverDays?: number;
};

export function calculateReorder(input: ReorderInput) {
  const windowDays = Math.max(input.windowDays ?? 30, 1);
  const leadTimeDays = Math.max(input.leadTimeDays ?? 7, 1);
  const targetCoverDays = Math.max(input.targetCoverDays ?? 14, leadTimeDays);
  const soldMilli = Math.max(input.soldMilli, 0);
  const dailySalesMilli = soldMilli / windowDays;
  const velocityReorderMilli = Math.ceil(dailySalesMilli * leadTimeDays);
  const effectiveReorderMilli = Math.max(input.configuredReorderMilli, velocityReorderMilli);
  const targetStockMilli = Math.max(input.configuredReorderMilli * 2, Math.ceil(dailySalesMilli * targetCoverDays));
  return {
    dailySalesMilli,
    velocityReorderMilli,
    effectiveReorderMilli,
    suggestedOrderMilli: Math.max(targetStockMilli - input.stockMilli, 0),
    daysOfCover: dailySalesMilli > 0 ? input.stockMilli / dailySalesMilli : null,
    needsReorder: input.stockMilli <= effectiveReorderMilli
  };
}
