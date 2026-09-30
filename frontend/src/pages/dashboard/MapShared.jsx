import React from "react";
import { Geographies, Geography } from "react-simple-maps";
import { scaleLinear } from "d3-scale";
import {
  formatACD,
  formatMoney,
  formatNumber,
  formatPercent,
} from "./formatters";

export const GEO_URL =
  "https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json";

// grey = no data, teal = data, navy + amber outline = selected
export const MAP = {
  ocean: "#F3F7FA",
  noData: "#E4EAF0",
  low: "#BFE6E0",
  high: "#0F766E",
  negative: "#D9534A",
  zero: "#F6E7C1",
  border: "#FFFFFF",
  selectedFill: "#12213A",
  selectedStroke: "#F59E0B",
};

export const DEFAULT_CENTER = [0, 20];
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 8;
export const TRANSLATE_EXTENT = [
  [0, 0],
  [800, 600],
];

export const METRICS = [
  { key: "totalCalls", label: "Total calls", format: (v) => formatNumber(v) },
  { key: "completedCalls", label: "Completed calls", format: (v) => formatNumber(v) },
  { key: "ASR", label: "ASR", format: (v) => formatPercent(v, 2) },
  { key: "ACD", label: "ACD (m:ss)", format: (v) => formatACD(v) },
  { key: "minutes", label: "Minutes", format: (v) => formatNumber(v, 2) },
  { key: "revenue", label: "Revenue", format: (v) => formatMoney(v, 2, 4) },
  { key: "cost", label: "Cost", format: (v) => formatMoney(v, 2, 4) },
  { key: "margin", label: "Margin", format: (v) => formatMoney(v, 2, 4) },
  { key: "marginPercentage", label: "Margin %", format: (v) => formatPercent(v, 2) },
];

// Metrics where negative values are meaningful (loss) -> red to teal scale
export const DIVERGING_METRICS = new Set(["margin", "marginPercentage"]);

// ── Country name matching ────────────────────────────────────────────────────
export const normalizeKey = (value = "") =>
  String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-zA-Z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

// Every name inside one group is treated as the same country.
const ALIAS_GROUPS = [
  ["United States of America", "United States", "USA", "US"],
  ["United Kingdom", "UK", "Great Britain"],
  ["United Arab Emirates", "UAE"],
  ["Russia", "Russian Federation"],
  ["South Korea", "Republic of Korea", "Korea South"],
  ["North Korea", "Dem. Rep. Korea", "Democratic People's Republic of Korea"],
  ["Czechia", "Czech Republic"],
  ["Vietnam", "Viet Nam"],
  ["Laos", "Lao PDR"],
  ["Syria", "Syrian Arab Republic"],
  ["Iran", "Iran (Islamic Republic of)"],
  ["Tanzania", "United Republic of Tanzania", "Tanzania (United Republic)"],
  ["Moldova", "Republic of Moldova"],
  ["Brunei", "Brunei Darussalam"],
  ["North Macedonia", "Macedonia"],
  ["Ivory Coast", "Côte d'Ivoire"],
  ["Democratic Republic of the Congo", "DR Congo", "Dem. Rep. Congo", "Congo (Kinshasa)"],
  ["Congo", "Republic of the Congo", "Congo (Brazzaville)"],
  ["Palestine", "West Bank and Gaza", "West Bank"],
  ["Netherlands", "The Netherlands"],
  ["Bosnia and Herzegovina", "Bosnia and Herz."],
  ["Dominican Republic", "Dominican Rep."],
  ["Central African Republic", "Central African Rep."],
  ["South Sudan", "S. Sudan"],
  ["Equatorial Guinea", "Eq. Guinea"],
  ["Eswatini", "Swaziland"],
  ["Myanmar", "Burma"],
  ["Cape Verde", "Cabo Verde"],
  ["Turkey", "Türkiye"],
];

const ALIAS_LOOKUP = ALIAS_GROUPS.reduce((acc, group) => {
  const canonical = normalizeKey(group[0]);
  group.forEach((name) => {
    acc[normalizeKey(name)] = canonical;
  });
  return acc;
}, {});

export const canonicalKey = (name) => {
  const key = normalizeKey(name);
  return ALIAS_LOOKUP[key] || key;
};

// ── Data helpers ─────────────────────────────────────────────────────────────
// Merge every trunk of the same country into one row.
export const buildMapData = (destinations) => {
  const indexed = {};

  (Array.isArray(destinations) ? destinations : []).forEach((row) => {
    if (!row?.destination) return;
    const key = canonicalKey(row.destination);
    if (!key) return;

    const entry = indexed[key] || {
      key,
      name: row.destination,
      trunks: [],
      sourceRows: 0,
      firstRow: row,
      totalCalls: 0,
      completedCalls: 0,
      minutes: 0,
      revenue: 0,
      cost: 0,
      margin: 0,
    };

    entry.sourceRows += 1;
    entry.totalCalls += Number(row.totalCalls) || 0;
    entry.completedCalls += Number(row.completedCalls) || 0;
    entry.minutes += Number(row.minutes) || 0;
    entry.revenue += Number(row.revenue) || 0;
    entry.cost += Number(row.cost) || 0;
    entry.margin += Number(row.margin) || 0;
    if (row.trunk && !entry.trunks.includes(row.trunk)) {
      entry.trunks.push(row.trunk);
    }
    indexed[key] = entry;
  });

  Object.values(indexed).forEach((entry) => {
    if (entry.sourceRows === 1) {
      // Single trunk: trust the values coming from the API
      entry.ASR = Number(entry.firstRow.ASR) || 0;
      entry.ACD = Number(entry.firstRow.ACD) || 0;
      entry.marginPercentage = Number(entry.firstRow.marginPercentage) || 0;
    } else {
      entry.ASR = entry.totalCalls
        ? (entry.completedCalls / entry.totalCalls) * 100
        : 0;
      entry.ACD = entry.completedCalls
        ? entry.minutes / entry.completedCalls
        : 0;
      entry.marginPercentage = entry.revenue
        ? (entry.margin / entry.revenue) * 100
        : 0;
    }
  });

  return indexed;
};

export const buildScale = (metricKey, rows) => {
  const values = rows.map((r) => Number(r[metricKey])).filter(Number.isFinite);
  const sequential = [MAP.low, MAP.high];

  if (!values.length) {
    return {
      colorFor: () => MAP.noData,
      min: 0,
      max: 0,
      gradient: `linear-gradient(to right, ${sequential.join(", ")})`,
    };
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const diverging = DIVERGING_METRICS.has(metricKey);

  let domain = [min, max];
  let stops = sequential;
  if (diverging && min < 0 && max > 0) {
    domain = [min, 0, max];
    stops = [MAP.negative, MAP.zero, MAP.high];
  } else if (diverging && max <= 0) {
    stops = [MAP.negative, MAP.zero];
  }

  const gradient = `linear-gradient(to right, ${stops.join(", ")})`;

  if (min === max) {
    const only = diverging && max < 0 ? MAP.negative : MAP.high;
    return { colorFor: () => only, min, max, gradient };
  }

  const scale = scaleLinear().domain(domain).range(stops).clamp(true);
  return { colorFor: (v) => scale(Number(v) || 0), min, max, gradient };
};

export const NOOP = () => {};

// ── Country layer (memoised: re-renders only when data / selection changes,
//    NOT on every mouse move) ────────────────────────────────────────────────
export const CountryLayer = React.memo(
  ({ rowsByKey, selectedKey, colorFor, metricKey, onHover, onLeave, onSelect }) => (
    <Geographies geography={GEO_URL}>
      {({ geographies }) => {
        const items = geographies
          .map((geo) => {
            const name =
              geo.properties?.name ||
              geo.properties?.NAME ||
              geo.properties?.ADMIN ||
              "";
            return { geo, name, row: rowsByKey[canonicalKey(name)] || null };
          })
          .filter((item) => item.name !== "Antarctica");

        // Draw the selected country last so its outline is never hidden
        items.sort(
          (a, b) =>
            Number(a.row?.key === selectedKey) -
            Number(b.row?.key === selectedKey),
        );

        return items.map(({ geo, row }) => {
          const hasData = !!row;
          const isSelected = hasData && row.key === selectedKey;
          const dimmed = hasData && !!selectedKey && !isSelected;

          const fill = isSelected
            ? MAP.selectedFill
            : hasData
              ? colorFor(row[metricKey])
              : MAP.noData;

          const base = { outline: "none", vectorEffect: "non-scaling-stroke" };

          return (
            <Geography
              key={geo.rsmKey}
              geography={geo}
              fill={fill}
              stroke={isSelected ? MAP.selectedStroke : MAP.border}
              strokeWidth={isSelected ? 2 : 0.6}
              opacity={dimmed ? 0.45 : 1}
              style={{
                default: base,
                hover: {
                  ...base,
                  filter: hasData && !isSelected ? "brightness(0.9)" : "none",
                  cursor: hasData ? "pointer" : "default",
                },
                pressed: base,
              }}
              onMouseEnter={hasData ? () => onHover(row) : undefined}
              onMouseLeave={hasData ? onLeave : undefined}
              onClick={hasData ? () => onSelect(row.key) : undefined}
            />
          );
        });
      }}
    </Geographies>
  ),
);