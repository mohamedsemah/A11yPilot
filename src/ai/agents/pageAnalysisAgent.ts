import type { PageMap } from "@/shared/schemas";

export type PageAnalysisAgentOutput = {
  summary: string;
  primaryContentSelectors: string[];
  distractionSelectors: string[];
  cautionSelectors: string[];
  mainRegions: Array<{
    id: string;
    type: string;
    selectors: string[];
    confidence: number;
    notes: string[];
  }>;
  metrics: {
    complexity: number;
    readability: number;
    motion: number;
    contrastRisk: number;
    formComplexity: number;
    landmarkCoverage: number;
  };
  insights: string[];
};

export const runPageAnalysisAgent = (pageMap: PageMap): PageAnalysisAgentOutput => {
  const mainRegions = pageMap.regions
    .filter((region) => ["main", "article", "section"].includes(region.type))
    .sort((left, right) => right.confidence - left.confidence)
    .slice(0, 4)
    .map((region) => ({
      id: region.id,
      type: region.type,
      selectors: region.selectors.slice(0, 3),
      confidence: region.confidence,
      notes: region.notes.slice(0, 3)
    }));

  const metrics = {
    complexity: pageMap.complexityScore,
    readability: pageMap.readabilityScore,
    motion: pageMap.motionSignals,
    contrastRisk: pageMap.contrastRiskScore,
    formComplexity: pageMap.formComplexityScore,
    landmarkCoverage: pageMap.landmarkCoverageScore
  };

  const numericInsights = [
    `Complexity score ${metrics.complexity.toFixed(2)}`,
    `Readability score ${metrics.readability.toFixed(2)}`,
    `Motion signal ${metrics.motion.toFixed(2)}`,
    `Contrast risk ${metrics.contrastRisk.toFixed(2)}`,
    `Form complexity ${metrics.formComplexity.toFixed(2)}`
  ];

  return {
    summary: pageMap.summary || numericInsights.join(" | "),
    primaryContentSelectors: pageMap.primaryContentSelectors.slice(0, 6),
    distractionSelectors: pageMap.distractionSelectors.slice(0, 8),
    cautionSelectors: pageMap.cautionSelectors.slice(0, 8),
    mainRegions,
    metrics,
    insights: [...pageMap.insights.slice(0, 6), ...numericInsights]
  };
};
