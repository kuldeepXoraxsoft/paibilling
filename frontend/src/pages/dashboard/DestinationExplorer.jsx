import React, { useCallback, useMemo, useRef, useState } from "react";
import { ComposableMap, ZoomableGroup } from "react-simple-maps";
import {
  Badge,
  Box,
  Flex,
  Grid,
  HStack,
  IconButton,
  Text,
  Tooltip,
} from "@chakra-ui/react";
import { FiMap, FiMaximize, FiMinus, FiPlus, FiX } from "react-icons/fi";
import EmptyState from "./EmptyState";
import { tabularNums, ui } from "./theme";
import {
  formatACD,
  formatNumber,
  formatPercent,
} from "./formatters";
import {
  CountryLayer,
  DEFAULT_CENTER,
  DIVERGING_METRICS,
  MAP,
  MAX_ZOOM,
  METRICS,
  MIN_ZOOM,
  TRANSLATE_EXTENT,
  buildScale,
} from "./MapShared";

const RANKING_LIMIT = 8;
const MAP_HEIGHT = "min(58vh, 520px)";

const MetricTile = ({ label, value, negative }) => (
  <Box
    bg={ui.surfaceAlt}
    border="1px solid"
    borderColor={ui.border}
    borderRadius="10px"
    px={3}
    py={2}
  >
    <Text fontSize="xs" color={ui.inkMuted} mb="2px">
      {label}
    </Text>
    <Text
      fontSize="sm"
      fontWeight={600}
      color={negative ? ui.negative : ui.ink}
      {...tabularNums}
    >
      {value}
    </Text>
  </Box>
);

const ZoomButton = ({ label, icon, onClick, isDisabled }) => (
  <Tooltip label={label} placement="left" hasArrow>
    <IconButton
      aria-label={label}
      icon={icon}
      onClick={onClick}
      isDisabled={isDisabled}
      size="sm"
      bg={ui.surface}
      color={ui.inkSoft}
      border="1px solid"
      borderColor={ui.border}
      borderRadius="8px"
      boxShadow="sm"
      _hover={{ bg: ui.primarySoft, color: ui.primary }}
    />
  </Tooltip>
);

// Interactive map + side panel (used inside the modal, "Map" tab)
const DestinationExplorer = ({
  rows,
  mapData,
  activeMetric,
  selectedKey,
  onSelect,
}) => {
  const [hovered, setHovered] = useState(null);
  const [view, setView] = useState({ zoom: MIN_ZOOM, coordinates: DEFAULT_CENTER });

  const containerRef = useRef(null);
  const tooltipRef = useRef(null);

  const metric = METRICS.find((m) => m.key === activeMetric) || METRICS[0];
  const isDivergingMetric = DIVERGING_METRICS.has(metric.key);

  const { colorFor, min, max, gradient } = useMemo(
    () => buildScale(activeMetric, rows),
    [activeMetric, rows],
  );

  const selectedRow = selectedKey ? mapData[selectedKey] || null : null;

  const ranking = useMemo(
    () =>
      [...rows]
        .sort((a, b) => (Number(b[activeMetric]) || 0) - (Number(a[activeMetric]) || 0))
        .slice(0, RANKING_LIMIT),
    [rows, activeMetric],
  );
  const rankingMax = useMemo(
    () =>
      ranking.reduce(
        (top, r) => Math.max(top, Math.abs(Number(r[activeMetric]) || 0)),
        0,
      ),
    [ranking, activeMetric],
  );

  const handleHover = useCallback((row) => setHovered(row), []);
  const handleLeave = useCallback(() => setHovered(null), []);

  // Tooltip follows the cursor by moving the DOM node directly (no React re-render)
  const handleMouseMove = useCallback((event) => {
    const box = containerRef.current;
    const tip = tooltipRef.current;
    if (!box || !tip) return;
    const rect = box.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const flip = x > rect.width - tip.offsetWidth - 24;
    const left = flip ? x - tip.offsetWidth - 14 : x + 14;
    const top = Math.max(8, y - 14);
    tip.style.transform = `translate(${left}px, ${top}px)`;
  }, []);

  // Page scroll stays smooth: the wheel only zooms while Ctrl / Cmd is held
  const filterZoomEvent = useCallback(
    (event) => event.type !== "wheel" || event.ctrlKey || event.metaKey,
    [],
  );

  const zoomIn = () =>
    setView((v) => ({ ...v, zoom: Math.min(MAX_ZOOM, v.zoom * 1.5) }));
  const zoomOut = () =>
    setView((v) => {
      const zoom = Math.max(MIN_ZOOM, v.zoom / 1.5);
      return zoom <= MIN_ZOOM + 0.001
        ? { zoom: MIN_ZOOM, coordinates: DEFAULT_CENTER }
        : { ...v, zoom };
    });
  const resetView = () =>
    setView({ zoom: MIN_ZOOM, coordinates: DEFAULT_CENTER });

  return (
    <Flex direction={{ base: "column", lg: "row" }}>
      {/* ── Map ── */}
      <Box
        flex={1}
        minW={0}
        position="relative"
        bg={MAP.ocean}
        ref={containerRef}
        onMouseMove={handleMouseMove}
      >
        <Flex position="absolute" top={3} right={3} zIndex={10} direction="column" gap={1}>
          <ZoomButton label="Zoom in" icon={<FiPlus />} onClick={zoomIn} isDisabled={view.zoom >= MAX_ZOOM} />
          <ZoomButton label="Zoom out" icon={<FiMinus />} onClick={zoomOut} isDisabled={view.zoom <= MIN_ZOOM} />
          <ZoomButton label="Reset view" icon={<FiMaximize />} onClick={resetView} />
        </Flex>

        <ComposableMap
          projectionConfig={{ scale: 147, center: DEFAULT_CENTER }}
          style={{ width: "100%", height: MAP_HEIGHT }}
        >
          <ZoomableGroup
            zoom={view.zoom}
            center={view.coordinates}
            minZoom={MIN_ZOOM}
            maxZoom={MAX_ZOOM}
            translateExtent={TRANSLATE_EXTENT}
            filterZoomEvent={filterZoomEvent}
            onMoveEnd={({ zoom, coordinates }) => setView({ zoom, coordinates })}
          >
            <CountryLayer
              rowsByKey={mapData}
              selectedKey={selectedKey}
              colorFor={colorFor}
              metricKey={activeMetric}
              onHover={handleHover}
              onLeave={handleLeave}
              onSelect={onSelect}
            />
          </ZoomableGroup>
        </ComposableMap>

        {/* Hover tooltip (position is set directly on the node) */}
        <Box
          ref={tooltipRef}
          position="absolute"
          top={0}
          left={0}
          zIndex={20}
          pointerEvents="none"
          opacity={hovered ? 1 : 0}
          transition="opacity 0.12s"
          bg={ui.ink}
          color="white"
          borderRadius="10px"
          boxShadow={ui.shadow}
          px={3}
          py={2}
          minW="170px"
          willChange="transform"
        >
          {hovered && (
            <>
              <Text fontSize="sm" fontWeight={600}>
                {hovered.name}
              </Text>
              <Text fontSize="xs" color="#7CC5BD" mb={2}>
                {metric.label}: {metric.format(hovered[activeMetric])}
              </Text>
              <HStack spacing={3} pt={2} borderTop="1px solid" borderColor="whiteAlpha.300">
                <Text fontSize="xs" color="whiteAlpha.700">
                  Calls{" "}
                  <Text as="span" color="white" {...tabularNums}>
                    {formatNumber(hovered.totalCalls)}
                  </Text>
                </Text>
                <Text fontSize="xs" color="whiteAlpha.700">
                  ASR{" "}
                  <Text as="span" color="white" {...tabularNums}>
                    {formatPercent(hovered.ASR, 1)}
                  </Text>
                </Text>
                <Text fontSize="xs" color="whiteAlpha.700">
                  ACD{" "}
                  <Text as="span" color="white" {...tabularNums}>
                    {formatACD(hovered.ACD)}
                  </Text>
                </Text>
              </HStack>
            </>
          )}
        </Box>

        {/* Legend */}
        <Box
          position="absolute"
          bottom={3}
          left={3}
          bg={ui.surface}
          border="1px solid"
          borderColor={ui.border}
          borderRadius="10px"
          boxShadow="sm"
          px={3}
          py={2}
        >
          <Text fontSize="xs" color={ui.inkSoft} fontWeight={500} mb={1}>
            {metric.label}
          </Text>
          <HStack spacing={2}>
            <Text fontSize="xs" color={ui.inkMuted} {...tabularNums}>
              {metric.format(min)}
            </Text>
            <Box h="8px" w="90px" borderRadius="full" style={{ background: gradient }} />
            <Text fontSize="xs" color={ui.inkMuted} {...tabularNums}>
              {metric.format(max)}
            </Text>
          </HStack>
          <HStack spacing={3} mt={2}>
            <HStack spacing={1}>
              <Box w="10px" h="10px" borderRadius="3px" bg={MAP.noData} />
              <Text fontSize="xs" color={ui.inkMuted}>No data</Text>
            </HStack>
            <HStack spacing={1}>
              <Box
                w="10px"
                h="10px"
                borderRadius="3px"
                bg={MAP.selectedFill}
                border="2px solid"
                borderColor={MAP.selectedStroke}
              />
              <Text fontSize="xs" color={ui.inkMuted}>Selected</Text>
            </HStack>
          </HStack>
        </Box>
      </Box>

      {/* ── Side panel ── */}
      <Box
        w={{ base: "full", lg: "300px" }}
        flexShrink={0}
        maxH={{ lg: MAP_HEIGHT }}
        overflowY="auto"
      >
        {selectedRow ? (
          <Box p={4}>
            <Flex justify="space-between" align="flex-start" mb={3} gap={2}>
              <Box minW={0}>
                <Text fontSize="md" fontWeight={600} color={ui.ink} noOfLines={2}>
                  {selectedRow.name}
                </Text>
                {selectedRow.trunks.length > 0 && (
                  <HStack spacing={1} mt={1} wrap="wrap">
                    {selectedRow.trunks.slice(0, 3).map((t) => (
                      <Badge
                        key={t}
                        bg="#EAEDFC"
                        color="#3B4FC4"
                        borderRadius="full"
                        px={2}
                        fontSize="11px"
                        textTransform="none"
                      >
                        {t}
                      </Badge>
                    ))}
                    {selectedRow.trunks.length > 3 && (
                      <Text fontSize="xs" color={ui.inkMuted}>
                        +{selectedRow.trunks.length - 3} more
                      </Text>
                    )}
                  </HStack>
                )}
              </Box>
              <IconButton
                aria-label="Clear selection"
                icon={<FiX />}
                size="xs"
                variant="ghost"
                color={ui.inkMuted}
                onClick={() => onSelect(selectedRow.key)}
              />
            </Flex>

            <Box bg={ui.primarySoft} borderRadius="12px" p={3} mb={3}>
              <Text fontSize="xs" color={ui.inkSoft}>
                {metric.label}
              </Text>
              <Text
                fontSize="2xl"
                fontWeight={600}
                color={
                  isDivergingMetric && Number(selectedRow[metric.key]) < 0
                    ? ui.negative
                    : ui.primary
                }
                {...tabularNums}
              >
                {metric.format(selectedRow[metric.key])}
              </Text>
            </Box>

            <Grid templateColumns="1fr 1fr" gap={2}>
              {METRICS.filter((m) => m.key !== metric.key).map((m) => (
                <MetricTile
                  key={m.key}
                  label={m.label}
                  value={m.format(selectedRow[m.key])}
                  negative={
                    DIVERGING_METRICS.has(m.key) && Number(selectedRow[m.key]) < 0
                  }
                />
              ))}
            </Grid>
          </Box>
        ) : ranking.length === 0 ? (
          <EmptyState
            icon={FiMap}
            title="No destination traffic"
            hint="Countries with calls in this range will light up on the map."
            minH="300px"
          />
        ) : (
          <Box p={4}>
            <Text fontSize="sm" fontWeight={600} color={ui.ink}>
              Top destinations
            </Text>
            <Text fontSize="xs" color={ui.inkMuted} mb={3}>
              By {metric.label.toLowerCase()}. Select one to see details.
            </Text>
            {ranking.map((row) => {
              const value = Number(row[activeMetric]) || 0;
              const share = rankingMax ? (Math.abs(value) / rankingMax) * 100 : 0;
              const negative = isDivergingMetric && value < 0;
              return (
                <Box
                  as="button"
                  type="button"
                  key={row.key}
                  w="full"
                  textAlign="left"
                  px={2}
                  py={2}
                  borderRadius="8px"
                  _hover={{ bg: ui.surfaceAlt }}
                  onClick={() => onSelect(row.key)}
                >
                  <Flex justify="space-between" gap={2}>
                    <Text fontSize="sm" fontWeight={500} color={ui.ink} isTruncated>
                      {row.name}
                    </Text>
                    <Text
                      fontSize="sm"
                      fontWeight={600}
                      color={negative ? ui.negative : ui.ink}
                      flexShrink={0}
                      {...tabularNums}
                    >
                      {metric.format(value)}
                    </Text>
                  </Flex>
                  <Box mt="6px" h="4px" borderRadius="full" bg={ui.primarySoft} overflow="hidden">
                    <Box
                      h="100%"
                      w={`${share}%`}
                      borderRadius="full"
                      bg={negative ? MAP.negative : ui.primary}
                    />
                  </Box>
                </Box>
              );
            })}
          </Box>
        )}
      </Box>
    </Flex>
  );
};

export default DestinationExplorer;