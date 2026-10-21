import React from "react";
import { Badge, Text } from "@chakra-ui/react";
import {
  formatCurrency,
  formatCurrencyRate,
  formatNumber,
  formatPercentage,
  formatDuration,
  formatTimetominutes,
} from "./formatters";

// ─── Shared cell renderers ───────────────────────────────────────────────────

const PercentBadge = ({ value, scheme }) => (
  <Badge
    borderRadius="full"
    px="8px" py="2px"
    fontWeight="500" fontSize="11px"
    colorScheme={scheme}
  >
    {formatPercentage(value)}
  </Badge>
);

const asrScheme = (value) => (value > 50 ? "green" : value > 20 ? "yellow" : "red");
const asrSchemeLoose = (value) => (value > 40 ? "green" : "orange");
const marginScheme = (value) => (value >= 0 ? "green" : "red");

const FailedCell = (_, row) => formatNumber((row.attempts || 0) - (row.completed || 0));

// ─── Column definitions ──────────────────────────────────────────────────────

export const buildHourlyColumns = () => [
  { key: "hour", header: "Hours", minWidth: "50px" },
  { key: "attempts", header: "Attempts", isNumeric: true, sortable: true, minWidth: "80px", render: (value) => formatNumber(value) },
  { key: "completed", header: "Completed", isNumeric: true, minWidth: "80px", sortable: true, render: (value) => formatNumber(value) },
  { key: "failed", header: "Failed", isNumeric: true, minWidth: "80px", render: FailedCell },
  {
    key: "asr", header: "ASR", isNumeric: true, minWidth: "50px",
    render: (value) => <PercentBadge value={value} scheme={asrScheme(value)} />,
  },
  { key: "acd", header: "ACD (min)", isNumeric: true, minWidth: "50px", render: (value) => formatDuration(value) },
  { key: "duration", header: "Duration (Min)", isNumeric: true, minWidth: "80px", render: (value) => formatTimetominutes(value) },
  { key: "revenue", header: "Revenue", isNumeric: true, minWidth: "80px", render: (value) => formatCurrency(value) },
  { key: "cost", header: "Cost", isNumeric: true, minWidth: "80px", render: (value) => formatCurrency(value) },
  {
    key: "margin", header: "Margin", isNumeric: true, minWidth: "80px",
    render: (value) => (
      <Text fontWeight="semibold" color={value >= 0 ? "green.600" : "red.500"}>
        {formatCurrency(value)}
      </Text>
    ),
  },
];

export const buildMarginColumns = (destinationBreakdown = false) => [
  { key: "accountOwner", header: "Account Owner", minWidth: "100px", render: (value) => value ?? "—" },
  { key: "accountName", header: "Customer", minWidth: "110px" },
  ...(destinationBreakdown ? [{ key: "destination", header: "Destination", minWidth: "120px" }] : []),
  { key: "attempts", header: "Attempts", isNumeric: true, minWidth: "80px", render: (value) => formatNumber(value) },
  { key: "completed", header: "Completed", isNumeric: true, minWidth: "80px", render: (value) => formatNumber(value) },
  { key: "failed", header: "Failed", isNumeric: true, minWidth: "60px", render: FailedCell },
  { key: "revenue", header: "Revenue", isNumeric: true, minWidth: "80px", render: (value) => formatCurrency(value) },
  { key: "cost", header: "Cost", isNumeric: true, minWidth: "80px", render: (value) => formatCurrency(value) },
  {
    key: "margin", header: "Margin", isNumeric: true, minWidth: "80px",
    render: (value) => (
      <Text color={value >= 0 ? "green.600" : "red.500"} fontWeight="bold">{formatCurrency(value)}</Text>
    ),
  },
  {
    key: "marginPercent", header: "Margin %", isNumeric: true, minWidth: "50px",
    render: (value) => <PercentBadge value={value} scheme={marginScheme(value)} />,
  },
  { key: "duration", header: "Duration (Min)", isNumeric: true, minWidth: "80px", render: (value) => formatTimetominutes(value) },
];

export const buildNegativeMarginColumns = () => [
  { key: "accountOwner", header: "Account Owner", minWidth: "110px", render: (value) => value ?? "—" },
  { key: "accountName", header: "Customer", minWidth: "110px" },
  { key: "destination", header: "Destination", minWidth: "110px" },
  { key: "attempts", header: "Attempts", isNumeric: true, minWidth: "80px", render: (value) => formatNumber(value) },
  { key: "completed", header: "Completed", isNumeric: true, minWidth: "80px", render: (value) => formatNumber(value) },
  { key: "failed", header: "Failed", isNumeric: true, minWidth: "80px", render: FailedCell },
  { key: "revenue", header: "Revenue", isNumeric: true, minWidth: "80px", render: (value) => formatCurrency(value) },
  { key: "cost", header: "Cost", isNumeric: true, minWidth: "80px", render: (value) => formatCurrency(value) },
  {
    key: "margin", header: "Margin", isNumeric: true, minWidth: "80px",
    render: (value) => <Text color="red.600" fontWeight="bold">{formatCurrency(value)}</Text>,
  },
  {
    key: "marginPercent", header: "Margin %", isNumeric: true, minWidth: "50px",
    render: (value) => <PercentBadge value={value} scheme="red" />,
  },
];

export const buildCustomerVendorColumns = (isVendorReport) => [
  { key: "accountOwner", header: "Account Owner", minWidth: "110px" },
  { key: "customer", header: "Customer", minWidth: "110px", render: (value) => <Text fontSize="13px">{value}</Text> },
  { key: "vendDestination", header: "Destination", minWidth: "110px" },
  { key: "vendor", header: "Vendor", minWidth: "110px", render: (value) => <Text fontSize="xs">{value}</Text> },
  { key: "attempts", header: "Attempts", isNumeric: true, minWidth: "80px", render: (value) => formatNumber(value) },
  { key: "completed", header: "Comp", isNumeric: true, minWidth: "80px", render: (value) => <Text color="green.600">{formatNumber(value)}</Text> },
  { key: "failed", header: "Failed", isNumeric: true, minWidth: "80px", render: FailedCell },
  {
    key: "asr", header: "ASR%", isNumeric: true, minWidth: "50px",
    render: (value) => <PercentBadge value={value} scheme={asrSchemeLoose(value)} />,
  },
  { key: "acd", header: "ACD", isNumeric: true, minWidth: "60px", render: (value) => formatDuration(value) },
  { key: "revenue", header: "Revenue", isNumeric: true, minWidth: "80px", render: (value) => formatCurrency(value) },
  { key: "revenuePerMin", header: "Rev/min", isNumeric: true, minWidth: "80px", render: (value) => formatCurrencyRate(value) },
  ...(isVendorReport
    ? [
        { key: "cost", header: "Cost", isNumeric: true, minWidth: "80px", render: (value) => formatCurrency(value) },
        { key: "costPerMin", header: "Cost/min", isNumeric: true, minWidth: "70px", render: (value) => formatCurrencyRate(value) },
      ]
    : []),
  {
    key: "margin", header: "Margin", isNumeric: true, minWidth: "80px",
    render: (value) => <Text color={value >= 0 ? "green.600" : "red.500"}>{formatCurrency(value)}</Text>,
  },
  { key: "marginPercent", header: "Margin %", isNumeric: true, minWidth: "80px", render: (value) => formatPercentage(value) },
];

export const buildCustomerOnlyColumns = () => [
  { key: "accountOwner", header: "Account Owner", minWidth: "110px", render: (value) => <Text fontSize="xs">{value ?? "—"}</Text> },
  { key: "customer", header: "Customer", minWidth: "110px", render: (value) => <Text fontSize="xs">{value}</Text> },
  { key: "vendDestination", header: "Destination", minWidth: "110px" },
  { key: "attempts", header: "Attempts", isNumeric: true, minWidth: "80px", render: (value) => formatNumber(value) },
  { key: "completed", header: "Comp", isNumeric: true, minWidth: "80px", render: (value) => <Text color="green.600">{formatNumber(value)}</Text> },
  {
    key: "asr", header: "ASR%", isNumeric: true, minWidth: "50px",
    render: (value) => <PercentBadge value={value} scheme={asrSchemeLoose(value)} />,
  },
  { key: "acd", header: "ACD", isNumeric: true, minWidth: "60px", render: (value) => formatDuration(value) },
  { key: "revenue", header: "Revenue", isNumeric: true, minWidth: "80px", render: (value) => formatCurrency(value) },
  { key: "revenuePerMin", header: "Rev/min", isNumeric: true, minWidth: "80px", render: (value) => formatCurrencyRate(value) },
  {
    key: "margin", header: "Margin", isNumeric: true, minWidth: "80px",
    render: (value) => <Text color={value >= 0 ? "green.600" : "red.500"}>{formatCurrency(value)}</Text>,
  },
  { key: "marginPercent", header: "Margin %", isNumeric: true, minWidth: "50px", render: (value) => formatPercentage(value) },
];

export const buildVendorOnlyColumns = () => [
  { key: "accountOwner", header: "Account Owner", minWidth: "110px", render: (value) => <Text fontSize="xs">{value ?? "—"}</Text> },
  { key: "vendor", header: "Vendor", minWidth: "110px", render: (value) => <Text fontSize="xs">{value}</Text> },
  { key: "vendDestination", header: "Destination Country", minWidth: "110px" },
  { key: "attempts", header: "Attempts", isNumeric: true, minWidth: "80px", render: (value) => formatNumber(value) },
  { key: "completed", header: "Comp", isNumeric: true, minWidth: "80px", render: (value) => <Text color="green.600">{formatNumber(value)}</Text> },
  { key: "failed", header: "Failed", isNumeric: true, minWidth: "80px", render: FailedCell },
  {
    key: "asr", header: "ASR%", isNumeric: true, minWidth: "50px",
    render: (value) => <PercentBadge value={value} scheme={asrSchemeLoose(value)} />,
  },
  { key: "acd", header: "ACD", isNumeric: true, minWidth: "60px", render: (value) => formatDuration(value) },
  { key: "cost", header: "Cost", isNumeric: true, minWidth: "80px", render: (value) => formatCurrency(value) },
  { key: "costPerMin", header: "Cost/min", isNumeric: true, minWidth: "80px", render: (value) => formatCurrencyRate(value) },
  {
    key: "margin", header: "Margin", isNumeric: true, minWidth: "80px",
    render: (value) => <Text color={value >= 0 ? "green.600" : "red.500"}>{formatCurrency(value)}</Text>,
  },
  { key: "marginPercent", header: "Margin %", isNumeric: true, minWidth: "50px", render: (value) => formatPercentage(value) },
];