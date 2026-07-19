import React from "react";
import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalCloseButton,
  ModalBody,
  HStack,
  VStack,
  Box,
  Text,
  Badge,
  Icon,
  Alert,
  AlertIcon,
  AlertDescription,
  Spinner,
  Center,
  SimpleGrid,
  Tabs,
  TabList,
  Tab,
  TabPanels,
  TabPanel,
  useColorModeValue,
} from "@chakra-ui/react";
import { FiList } from "react-icons/fi";
import DataTable from "../../DataTable";

const formatRate = (value) => {
  if (value === null || value === undefined) return "-";
  return Number(value).toFixed(5);
};

const ChangesModal = ({ isOpen, onClose, loading, changesData }) => {
  const borderColor = useColorModeValue("gray.200", "gray.700");

  // ── Column builders ─────────────────────────────────────────────
  const buildAddedColumns = () => [
    { key: "destination", header: "Destination", render: (_v, row) => row.destination || "—" },
    { key: "areaPrefix", header: "Area Prefix", render: (_v, row) => row.areaPrefix || "—" },
    { key: "areaName", header: "Area Name", render: (_v, row) => row.areaName || "—" },
    {
      key: "rate",
      header: "Rate (Minute) USD",
      isNumeric: true,
      render: (_v, row) => (
        <Text textAlign="right" fontVariantNumeric="tabular-nums" color="green.600" fontWeight="600">
          {formatRate(row.current?.rate)}
        </Text>
      ),
    },
    {
      key: "billingCycle",
      header: "Billing Cycle",
      render: (_v, row) => row.current?.billingCycle || "—",
    },
  ];

  const buildRemovedColumns = () => [
    { key: "destination", header: "Destination", render: (_v, row) => row.destination || "—" },
    { key: "areaPrefix", header: "Area Prefix", render: (_v, row) => row.areaPrefix || "—" },
    { key: "areaName", header: "Area Name", render: (_v, row) => row.areaName || "—" },
    {
      key: "rate",
      header: "Rate (Minute) USD",
      isNumeric: true,
      render: (_v, row) => (
        <Text
          textAlign="right"
          fontVariantNumeric="tabular-nums"
          color="red.600"
          fontWeight="600"
          textDecoration="line-through"
        >
          {formatRate(row.previous?.rate)}
        </Text>
      ),
    },
    {
      key: "billingCycle",
      header: "Billing Cycle",
      render: (_v, row) => (
        <Text textDecoration="line-through" color="red.600">
          {row.previous?.billingCycle || "—"}
        </Text>
      ),
    },
  ];

  const buildUpdatedColumns = () => [
    { key: "destination", header: "Destination", render: (_v, row) => row.destination || "—" },
    { key: "areaPrefix", header: "Area Prefix", render: (_v, row) => row.areaPrefix || "—" },
    { key: "areaName", header: "Area Name", render: (_v, row) => row.areaName || "—" },
    {
      key: "oldRate",
      header: "Old Rate",
      isNumeric: true,
      render: (_v, row) => (
        <Text textAlign="right" fontVariantNumeric="tabular-nums" color="gray.500">
          {formatRate(row.previous?.rate)}
        </Text>
      ),
    },
    {
      key: "newRate",
      header: "New Rate",
      isNumeric: true,
      render: (_v, row) => {
        const changed = Number(row.previous?.rate) !== Number(row.current?.rate);
        return (
          <Text
            textAlign="right"
            fontVariantNumeric="tabular-nums"
            fontWeight={changed ? "700" : "400"}
            color={changed ? "orange.600" : "inherit"}
          >
            {formatRate(row.current?.rate)}
          </Text>
        );
      },
    },
    {
      key: "oldBilling",
      header: "Old Billing Cycle",
      render: (_v, row) => <Text color="gray.500">{row.previous?.billingCycle || "—"}</Text>,
    },
    {
      key: "newBilling",
      header: "New Billing Cycle",
      render: (_v, row) => {
        const changed = row.previous?.billingCycle !== row.current?.billingCycle;
        return (
          <Text fontWeight={changed ? "700" : "400"} color={changed ? "orange.600" : "inherit"}>
            {row.current?.billingCycle || "—"}
          </Text>
        );
      },
    },
  ];

  const SECTIONS = [
    { type: "updated", label: "Updated", color: "blue", columns: buildUpdatedColumns() },
    { type: "added", label: "Added", color: "blue", columns: buildAddedColumns() },
    { type: "removed", label: "Removed", color: "blue", columns: buildRemovedColumns() },
  ];

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="4xl" isCentered scrollBehavior="inside">
      <ModalOverlay backdropFilter="blur(1px)" />
      <ModalContent borderRadius="xl" overflow="hidden">
        <ModalHeader bg="blue.500" fontSize="md">
          <HStack spacing={2}>
            <Icon color={"white"} as={FiList} />
            <Text color={"white"}>Rate Changes (Current vs Previous)</Text>
          </HStack>
        </ModalHeader>
        <ModalCloseButton color={"white"} />
        <ModalBody mb={4} maxH="75vh" overflowY="auto">
          {loading ? (
            <Center py={10}>
              <Spinner color="blue.500" boxSize={35} />
            </Center>
          ) : !changesData ? (
            <Alert status="info" borderRadius="lg">
              <AlertIcon />
              <AlertDescription>No comparison data loaded.</AlertDescription>
            </Alert>
          ) : !changesData.previous ? (
            <Alert colorScheme="gray" borderRadius="lg">
              <AlertIcon />
              <AlertDescription>
                {changesData.message ||
                  "Only one version exists — nothing to compare against yet."}
              </AlertDescription>
            </Alert>
          ) : (
            <VStack spacing={5} align="stretch">
              <SimpleGrid columns={3} spacing={4}>
                <Box p={4} bg={useColorModeValue("green.50", "green.900")} borderRadius="lg" textAlign="center">
                  <Text fontSize="2xl" fontWeight="700" color="green.500">
                    {changesData.changeTracking?.added?.length || 0}
                  </Text>
                  <Badge colorScheme="green" borderRadius={"full"} px={2}>Added</Badge>
                </Box>
                <Box p={4} bg={useColorModeValue("orange.50", "orange.900")} borderRadius="lg" textAlign="center">
                  <Text fontSize="2xl" fontWeight="700" color="orange.500">
                    {changesData.changeTracking?.updated?.length || 0}
                  </Text>
                  <Badge colorScheme="orange" borderRadius={"full"} px={2}>Updated</Badge>
                </Box>
                <Box p={4} bg={useColorModeValue("red.50", "red.900")} borderRadius="lg" textAlign="center">
                  <Text fontSize="2xl" fontWeight="700" color="red.500">
                    {changesData.changeTracking?.removed?.length || 0}
                  </Text>
                  <Badge colorScheme="red" borderRadius={"full"} px={2}>Removed</Badge>
                </Box>
              </SimpleGrid>

              <Box p={4} border="1px solid" borderColor={borderColor} borderRadius="lg">
                <Text fontWeight="700" mb={3}>Current Version</Text>
                <SimpleGrid columns={2} spacing={3}>
                  <Box>
                    <Text fontSize="xs" color="gray.500">Account</Text>
                    <Text fontSize="sm">{changesData.current.accountName || "—"}</Text>
                  </Box>
                  <Box>
                    <Text fontSize="xs" color="gray.500">Trunk</Text>
                    <Text fontSize="sm">{changesData.current.trunk}</Text>
                  </Box>
                  <Box>
                    <Text fontSize="xs" color="gray.500">Uploaded</Text>
                    <Text fontSize="sm">
                      {changesData.current.uploadedAt
                        ? new Date(changesData.current.uploadedAt).toLocaleString()
                        : "-"}
                    </Text>
                  </Box>
                  <Box>
                    <Text fontSize="xs" color="gray.500">Effective Date</Text>
                    <Text fontSize="sm">
                      {changesData.current.effectiveDate
                        ? new Date(changesData.current.effectiveDate).toLocaleDateString()
                        : "-"}
                    </Text>
                  </Box>
                  <Box>
                    <Text fontSize="xs" color="gray.500">Uploaded By</Text>
                    <Text fontSize="sm">
                      {changesData.current.uploadedBy?.first_name || ""}{" "}
                      {changesData.current.uploadedBy?.last_name || ""}{" "}
                      {changesData.current.uploadedBy?.email
                        ? `(${changesData.current.uploadedBy.email})`
                        : ""}
                    </Text>
                  </Box>
                  <Box>
                    <Text fontSize="xs" color="gray.500">Total Rates</Text>
                    <Text fontSize="sm">{changesData.current.totalRates ?? 0}</Text>
                  </Box>
                </SimpleGrid>
              </Box>

              <Tabs variant="line" isFitted>
                <TabList gap={2} mb={3}>
                  {SECTIONS.map(({ type, label, color }) => {
                    const count = changesData.changeTracking?.[type]?.length || 0;
                    return (
                      <Tab
                        key={type}
                        color={`${color}.600`}
                      >
                        {label} ({count})
                      </Tab>
                    );
                  })}
                </TabList>
                <TabPanels>
                  {SECTIONS.map(({ type, label, columns }) => {
                    const rows = changesData.changeTracking?.[type] || [];
                    return (
                      <TabPanel key={type} px={0}>
                        <DataTable
                          isLoading={false}
                          emptyMessage={`No ${label.toLowerCase()} destinations.`}
                          columns={columns}
                          data={rows}
                          striped
                          rowactions={false}
                          height={rows.length ? "320px" : "320px"}
                        />
                      </TabPanel>
                    );
                  })}
                </TabPanels>
              </Tabs>
            </VStack>
          )}
        </ModalBody>
      </ModalContent>
    </Modal>
  );
};

export default ChangesModal;