import React, { useCallback, useMemo, useState } from "react";
import { ComposableMap } from "react-simple-maps";
import {
  Box,
  Button,
  Flex,
  HStack,
  IconButton,
  Spinner,
  Text,
  useDisclosure,
} from "@chakra-ui/react";
import { FiArrowRight, FiMap, FiMaximize2 } from "react-icons/fi";
import SectionCard from "./dashboard/SectionCard";
import EmptyState from "./dashboard/EmptyState";
import DestinationMapModal from "./dashboard/DestinationMapModal";
import { tabularNums, ui } from "./dashboard/theme";
import {
  CountryLayer,
  MAP,
  METRICS,
  NOOP,
  buildMapData,
  buildScale,
} from "./dashboard/MapShared";

const PREVIEW_METRIC = "totalCalls";
const PREVIEW_LIMIT = 10;

const DestinationMap = ({ destinations = [], loading = false, rangeLabel = "" }) => {
  const { isOpen, onOpen, onClose } = useDisclosure();
  const [initialKey, setInitialKey] = useState(null);
  const [initialTab, setInitialTab] = useState(0);

  const mapData = useMemo(() => buildMapData(destinations), [destinations]);
  const rows = useMemo(() => Object.values(mapData), [mapData]);

  const { colorFor } = useMemo(
    () => buildScale(PREVIEW_METRIC, rows),
    [rows],
  );

  const metric = METRICS.find((m) => m.key === PREVIEW_METRIC);

  const ranking = useMemo(
    () =>
      [...rows]
        .sort((a, b) => (Number(b[PREVIEW_METRIC]) || 0) - (Number(a[PREVIEW_METRIC]) || 0))
        .slice(0, PREVIEW_LIMIT),
    [rows],
  );
  const rankingMax = ranking.length ? Number(ranking[0][PREVIEW_METRIC]) || 0 : 0;

  const openModal = useCallback(
    (key = null, tab = 0) => {
      setInitialKey(key);
      setInitialTab(tab);
      onOpen();
    },
    [onOpen],
  );

  const onThumbnailKeyDown = (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openModal();
    }
  };

  return (
    <>
      <SectionCard
        h="full"
        icon={FiMap}
        tone="teal"
        title="Destination traffic"
        bodyProps={{ p: 2 }}
        action={
          <IconButton
            aria-label="Open full map"
            icon={<FiMaximize2 />}
            size="sm"
            variant="outline"
            borderRadius="10px"
            borderColor={ui.border}
            bg={ui.surface}
            color={ui.primary}
            onClick={() => openModal()}
          />
        }
      >
        {loading ? (
          <>
            <Flex py={10} justify="center" align="center">
                                     <Spinner size="md" color="gray.400" />
                                   </Flex>
          </>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={FiMap}
            title="No destination traffic"
            hint="Countries with calls in this range will show up here."
            minH="260px"
          />
        ) : (
          <>
            {/* Static thumbnail: whole area is one big click target */}
            <Box
              role="button"
              tabIndex={0}
              aria-label="Open full destination map"
              onClick={() => openModal()}
              onKeyDown={onThumbnailKeyDown}
              position="relative"
              bg={MAP.ocean}
              border="1px solid"
              borderColor={ui.border}
              borderRadius="12px"
              overflow="hidden"
              cursor="pointer"
              transition="all 0.15s"
              _hover={{ borderColor: ui.primary, boxShadow: ui.shadow }}
              _focusVisible={{ outline: "2px solid", outlineColor: ui.primary }}
            >
              <Box pointerEvents="none">
                <ComposableMap
                  width={800}
                  height={380}
                  projectionConfig={{ scale: 150, center: [10, 15] }}
                  style={{ width: "100%", height: "auto", display: "block" }}
                >
                  <CountryLayer
                    rowsByKey={mapData}
                    selectedKey={null}
                    colorFor={colorFor}
                    metricKey={PREVIEW_METRIC}
                    onHover={NOOP}
                    onLeave={NOOP}
                    onSelect={NOOP}
                  />
                </ComposableMap>
              </Box>
              <HStack
                position="absolute"
                right={2}
                bottom={2}
                spacing={1}
                px={2}
                py="2px"
                bg={ui.surface}
                border="1px solid"
                borderColor={ui.border}
                borderRadius="full"
                boxShadow="sm"
                color={ui.primary}
              >
                <FiMaximize2 size={12} />
                <Text fontSize="xs" fontWeight={600}>
                  Open full map
                </Text>
              </HStack>
            </Box>

            {/* Top countries */}
            <Text fontSize="xs" color={ui.inkMuted} mt={4} mb={1}>
              Top countries by {metric.label.toLowerCase()}
            </Text>
           <Box
              maxH="200px"
              overflowY="auto"
              pr={1}
              
            >
              {ranking.map((row, index) => {
                const value = Number(row[PREVIEW_METRIC]) || 0;
                const share = rankingMax ? (value / rankingMax) * 100 : 0;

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
                    onClick={() => openModal(row.key, 0)}
                  >
                    <Flex justify="space-between" gap={2}>
                      <HStack spacing={2} minW={0}>
                        <Text
                          fontSize="xs"
                          color={ui.inkMuted}
                          w="14px"
                          flexShrink={0}
                          {...tabularNums}
                        >
                          {index + 1}
                        </Text>

                        <Text
                          fontSize="sm"
                          fontWeight={500}
                          color={ui.ink}
                          isTruncated
                        >
                          {row.name}
                        </Text>
                      </HStack>

                      <Text
                        fontSize="sm"
                        fontWeight={600}
                        color={ui.ink}
                        flexShrink={0}
                        {...tabularNums}
                      >
                        {metric.format(value)}
                      </Text>
                    </Flex>

                    <Box
                      mt="6px"
                      ml="22px" 
                      h="4px"
                      borderRadius="full"
                      bg={ui.primarySoft}
                      overflow="hidden"
                    >
                      <Box
                        h="100%"
                        w={`${share}%`}
                        borderRadius="full"
                        // bg={ui.primary}
                        bg={"blue.500"}
                      />
                    </Box>
                  </Box>
                );
              })}
            </Box>

            {/* <Button
              mt={3}
              size="xs"
              variant="ghost"
              color={ui.primary}
              rightIcon={<FiArrowRight />}
              onClick={() => openModal(null)}
              _hover={{ bg: ui.primarySoft }}
            >
              See all {rows.length} countries
            </Button> */}
          </>
        )}
      </SectionCard>

      <DestinationMapModal
        isOpen={isOpen}
        onClose={onClose}
        mapData={mapData}
        rows={rows}
        initialKey={initialKey}
        initialTab={initialTab}
        rangeLabel={rangeLabel}
      />
    </>
  );
};

export default DestinationMap;