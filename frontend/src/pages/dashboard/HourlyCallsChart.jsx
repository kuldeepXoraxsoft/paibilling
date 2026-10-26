import React, { useMemo } from "react";
import { Box,Flex, HStack, Spinner, Text } from "@chakra-ui/react";
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { FiBarChart2 } from "react-icons/fi";
import EmptyState from "./EmptyState";
import { ui } from "./theme";
import { formatNumber } from "./formatters";

const SERIES = {
  calls: { label: "Calls", color: ui.primary },
  average: { label: "3-hour average", color: ui.amber },
};

const ChartTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <Box
      bg={ui.surface}
      border="1px solid"
      borderColor={ui.border}
      borderRadius="10px"
      boxShadow={ui.shadow}
      px={3}
      py={2}
    >
      <Text fontSize="xs" color={ui.inkMuted} mb={1}>
        {label}
      </Text>
      {payload.map((item) => {
        const meta = SERIES[item.dataKey];
        if (!meta) return null;
        return (
          <HStack key={item.dataKey} spacing={2}>
            <Box w="8px" h="8px" borderRadius="full" bg={meta.color} />
            <Text fontSize="xs" color={ui.inkSoft}>
              {meta.label}
            </Text>
            <Text fontSize="xs" fontWeight={600} color={ui.ink} ml="auto" pl={3}>
              {formatNumber(item.value, 1)}
            </Text>
          </HStack>
        );
      })}
    </Box>
  );
};

// Returns { peak, hasCalls } so the parent card can show a useful subtitle
export const getHourlyPeak = (data = []) => {
  const peak = data.reduce(
    (best, item) =>
      Number(item.calls) > (best ? Number(best.calls) : -1) ? item : best,
    null,
  );
  return { peak, hasCalls: data.some((d) => Number(d.calls) > 0) };
};

const HourlyCallsChart = ({ data = [], loading = false }) => {
  const { peak, hasCalls } = useMemo(() => getHourlyPeak(data), [data]);

  if (loading) {
    return  <Flex py={10} justify="center" align="center">
                              <Spinner size="md" color="gray.400" />
                            </Flex>;
  }

  if (!hasCalls) {
    return (
      <EmptyState
        icon={FiBarChart2}
        title="No calls in this range"
        hint="Hourly volume will appear here once calls are processed."
        minH={{ base: "220px", md: "300px" }}
      />
    );
  }

  return (
    <Box h={{ base: "220px", md: "300px" }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={ui.border} strokeDasharray="3 3" />
          <XAxis
            dataKey="hour"
            stroke={ui.inkMuted}
            // stroke="blue.700"
            tick={{ fontSize: 11 }}
            tickLine={false}
            axisLine={{ stroke: ui.border }}
          />
          <YAxis
            stroke={ui.inkMuted}
            // stroke="blue.400"
            tick={{ fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
            width={44}
          />
          <Tooltip content={<ChartTooltip />} cursor={{ fill: ui.surfaceAlt }} />
          <Legend
            verticalAlign="top"
            align="right"
            iconType="circle"
            iconSize={8}
            wrapperStyle={{ fontSize: "12px", paddingBottom: "8px" }}
          />
          <Bar
            dataKey="calls"
            name={SERIES.calls.label}
            radius={[6, 6, 0, 0]}
            maxBarSize={28}
          >
            {data.map((d) => (
                <Cell
                  key={d.hour}
                  fill={peak && d.hour === peak.hour ? "#2B6CB0" : "#3182CE"}
                />
              ))}
          </Bar>
          <Line
            type="monotone"
            dataKey="average"
            name={SERIES.average.label}
            stroke={ui.amber}
            strokeWidth={2}
            dot={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </Box>
  );
};

export default HourlyCallsChart;