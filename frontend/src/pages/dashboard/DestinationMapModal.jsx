import React, { useCallback, useState } from "react";
import {
  Box,
  Flex,
  HStack,
  Icon,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalHeader,
  ModalOverlay,
  Select,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  Text,
} from "@chakra-ui/react";
import { FiGlobe, FiMap } from "react-icons/fi";
import IconTile from "./IconTile";
import DestinationExplorer from "./DestinationExplorer";
import { ui } from "./theme";
import { METRICS } from "./MapShared";



const ModalInner = ({ mapData, rows, initialKey, initialTab, rangeLabel }) => {
  const [tabIndex, setTabIndex] = useState(initialTab);
  const [activeMetric, setActiveMetric] = useState("totalCalls");
  const [selectedKey, setSelectedKey] = useState(initialKey);

  const handleSelect = useCallback(
    (key) => setSelectedKey((prev) => (prev === key ? null : key)),
    [],
  );

  return (
    <>
      <ModalHeader
        px={5}
        py={2}
        borderBottom="1px solid"
        borderColor={ui.border}
        bg={ui.surfaceAlt}
      >
        <HStack spacing={3}>
          <IconTile icon={FiMap} tone="teal" />
          <Box>
            <Text fontSize="lg" fontWeight={600} color={ui.ink}>
              Destination traffic
            </Text>
          </Box>
        </HStack>
      </ModalHeader>
      <ModalCloseButton top={4} right={4} />

      <ModalBody p={0}>
        <Tabs
          index={tabIndex}
          onChange={setTabIndex}
          isLazy
          lazyBehavior="keepMounted"
          variant="unstyled"
        >
          <Flex
            justify="space-between"
            align="center"
            gap={3}
            wrap="wrap"
            px={4}
            py={3}
            borderBottom="1px solid"
            borderColor={ui.border}
          >
           

              <Select
                size="sm"
                h="36px"
                w={{ base: "full", md: "190px" }}
                value={activeMetric}
                onChange={(e) => setActiveMetric(e.target.value)}
                bg={ui.surface}
                color={ui.inkSoft}
                fontWeight={500}
                borderRadius="10px"
                borderColor={ui.border}
                aria-label="Map metric"
              >
                {METRICS.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label}
                  </option>
                ))}
              </Select>
          </Flex>

          <TabPanels>
            <TabPanel p={0}>
              <DestinationExplorer
                rows={rows}
                mapData={mapData}
                activeMetric={activeMetric}
                selectedKey={selectedKey}
                onSelect={handleSelect}
              />
            </TabPanel>
          </TabPanels>
        </Tabs>
      </ModalBody>
    </>
  );
};

const DestinationMapModal = ({
  isOpen,
  onClose,
  mapData,
  rows,
  initialKey = null,
  initialTab = 0,
  rangeLabel = "",
}) => (
  <Modal
    isOpen={isOpen}
    onClose={onClose}
    size="6xl"
    isCentered
    scrollBehavior="inside"
    motionPreset="slideInBottom"
  >
    <ModalOverlay bg="blackAlpha.600" backdropFilter="blur(4px)" />
    <ModalContent borderRadius="16px" overflow="hidden" mx={2} maxH="92vh">
      <ModalInner
        mapData={mapData}
        rows={rows}
        initialKey={initialKey}
        initialTab={initialTab}
        rangeLabel={rangeLabel}
      />
    </ModalContent>
  </Modal>
);

export default DestinationMapModal;