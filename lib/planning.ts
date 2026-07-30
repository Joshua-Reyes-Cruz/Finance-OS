import type { InvestmentProjectionPoint } from "./types";

export type ProjectionAssumptions = {
  startingValue: number;
  oneTimeInvestment?: number;
  monthlyContribution: number;
  years: number;
  conservativeRate?: number;
  expectedRate?: number;
  aggressiveRate?: number;
};

function futureValue(
  principal: number,
  monthlyContribution: number,
  years: number,
  annualRate: number,
) {
  const monthlyRate = annualRate / 12;
  const months = years * 12;
  const principalValue = principal * Math.pow(1 + monthlyRate, months);
  const contributionValue =
    monthlyRate === 0
      ? monthlyContribution * months
      : monthlyContribution *
        ((Math.pow(1 + monthlyRate, months) - 1) / monthlyRate);
  return Math.round(principalValue + contributionValue);
}

export function buildInvestmentProjection({
  startingValue,
  oneTimeInvestment = 0,
  monthlyContribution,
  years,
  conservativeRate = 0.03,
  expectedRate = 0.07,
  aggressiveRate = 0.1,
}: ProjectionAssumptions): InvestmentProjectionPoint[] {
  const principal = startingValue + oneTimeInvestment;

  return Array.from({ length: years + 1 }, (_, year) => ({
    year,
    label: year === 0 ? "Today" : `${year}Y`,
    contributions: principal + monthlyContribution * year * 12,
    conservative: futureValue(
      principal,
      monthlyContribution,
      year,
      conservativeRate,
    ),
    expected: futureValue(
      principal,
      monthlyContribution,
      year,
      expectedRate,
    ),
    aggressive: futureValue(
      principal,
      monthlyContribution,
      year,
      aggressiveRate,
    ),
  }));
}
