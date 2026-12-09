import React from "react";
import { Box, Center, HStack, Icon, SimpleGrid, Text, VStack } from "@chakra-ui/react";
import { T } from "./theme";
import { formatCurrency, formatPercentage, formatDuration, formatNumber } from "./formatters";

// ─── KPI strip (margin / ASR / ACD / total calls) ───────────────────────────
// Same "quiet card, single accent" language as the MissingGateways summary
// cards — color is reserved for margin/ASR sign, not decoration.

export const DashboardMetrics = React.memo(({ metrics }) => {
  const marginPct = metrics.totalRevenue > 0
    ? ((metrics.totalMargin / metrics.totalRevenue) * 100).toFixed(2)
    : "0.00";

  const items = [
    { label: "Margin",      value: `${formatCurrency(metrics.totalMargin)} (${marginPct}%)`, tone: metrics.totalMargin >= 0 ? T.positive : T.negative },
    { label: "ASR",         value: formatPercentage(metrics.avgASR), tone: metrics.avgASR > 20 ? T.positive : T.negative },
    { label: "ACD (min)",   value: formatDuration(metrics.avgACD), tone: T.muted },
    { label: "Total Calls", value: formatNumber(metrics.totalCalls), tone: T.muted },
  ];

  return (
    <Box bg={T.card} border="1px solid" borderColor={T.border} borderRadius="16px"
      boxShadow={T.shadow} px={{ base: 5, md: 6 }} py={4} mb={4}>
      <SimpleGrid columns={{ base: 2, md: 2, lg: 4 }} spacing={{ base: 4, lg: 6 }}>
        {items.map((item) => (
          <HStack key={item.label} align="center" spacing={3}>
            <Box w="3px" h="28px" borderRadius="full" bg={item.tone} flexShrink={0} />
            <VStack align="start" spacing={0}>
              <Text fontWeight={500} fontSize="xs" color={T.muted}>{item.label}</Text>
              <Text fontWeight={700} fontSize="sm" color={item.tone === T.muted ? T.ink : item.tone}
                sx={{ fontVariantNumeric: "tabular-nums" }}>
                {item.value}
              </Text>
            </VStack>
          </HStack>
        ))}
      </SimpleGrid>
    </Box>
  );
});
DashboardMetrics.displayName = "DashboardMetrics";

// ─── Report summary cards ────────────────────────────────────────────────────
// `stat.color` from the old per-report config is ignored on purpose — every
// card uses the same soft-blue accent now, so the row reads as one set
// instead of a rainbow of unrelated colors.

const ReportSummaryCard = ({ stat, fullWidthOnMobile = false }) => (
  <Box
    px={5} py={2} borderRadius="16px" bg={T.card} border="1px solid" borderColor={T.border} boxShadow={T.shadow}
    gridColumn={{ base: fullWidthOnMobile ? "1 / -1" : "auto", lg: "auto" }}
  >
    <HStack justify="space-between" align="center" mb={0}>
      <Text color={T.muted} fontSize="xs" fontWeight={600}>{stat.label}</Text>
      <Center boxSize="28px" borderRadius="8px" bg={T.accentSoft}>
        <Icon as={stat.icon} color={T.accent} boxSize="14px" />
      </Center>
    </HStack>
    <Text color={T.ink} fontWeight={500} fontSize="xl" letterSpacing="-0.02em"
      sx={{ fontVariantNumeric: "tabular-nums" }}>
      {stat.value}
    </Text>
  </Box>
);

export const ReportSummaryCards = React.memo(({ stats }) => {
  const desktopColumns = Math.min(Math.max(stats.length, 1), 5);
  const isOdd = stats.length % 2 === 1;

  return (
    <SimpleGrid columns={{ base: 2, sm: 2, lg: desktopColumns }} spacing={4} mb={4}>
      {stats.map((stat, index) => (
        <ReportSummaryCard
          key={stat.label}
          stat={stat}
          fullWidthOnMobile={isOdd && index === stats.length - 1}
        />
      ))}
    </SimpleGrid>
  );
});
ReportSummaryCards.displayName = "ReportSummaryCards";