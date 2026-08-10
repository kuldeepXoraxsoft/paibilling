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
  Flex,
  Text,
  Badge,
  Icon,
  Alert,
  AlertIcon,
  AlertDescription,
  Spinner,
  Center,
  useColorModeValue,
  IconButton,
} from "@chakra-ui/react";
import { FiClock, FiTrash2 } from "react-icons/fi";
import { formatDateTimeLocal } from "../../../utils/formatDate";

const STATUS_COLOR = {
  Active: "green",
  Pending: "blue",
  Historical: "gray",
};

const classifyHistoryRows = (rows) => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const byPrefix = new Map();
  for (const row of rows) {
    if (!byPrefix.has(row.areaPrefix)) byPrefix.set(row.areaPrefix, []);
    byPrefix.get(row.areaPrefix).push(row);
  }

  const result = [];
  for (const [, list] of byPrefix) {
    const sorted = [...list].sort((a, b) => String(b.effectiveDate).localeCompare(String(a.effectiveDate)));
    let activeFound = false;
    for (const row of sorted) {
      let status;
      if (String(row.effectiveDate) > todayStr) status = "Pending";
      else if (!activeFound) {
        status = "Active";
        activeFound = true;
      } else {
        status = "Historical";
      }
      result.push({ ...row, status });
    }
  }

  return result.sort(
    (a, b) =>
      a.areaPrefix.localeCompare(b.areaPrefix) ||
      String(b.effectiveDate).localeCompare(String(a.effectiveDate)),
  );
};

const HistoryModal = ({ isOpen, onClose, loading, rateHistory, userMap, onRequestDelete }) => {
  const borderColor = useColorModeValue("gray.200", "gray.700");
  const rows = classifyHistoryRows(rateHistory || []);
  const resolveUserName = (userMap, id) => {
  if (!id) return null;
  return userMap?.get(id) || null;
};

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="xl" isCentered>
      <ModalOverlay backdropFilter="blur(1px)" />
      <ModalContent borderRadius="xl" overflow="hidden">
        <ModalHeader bg="blue.500" fontSize="md">
          <HStack spacing={2}>
            <Icon color={"white"} as={FiClock} />
            <Text color={"white"}>Rate History</Text>
          </HStack>
        </ModalHeader>
        <ModalCloseButton color={"white"} />
        <ModalBody py={4} maxH="70vh" minH="400px" overflowY="auto">
          {loading ? (
              <Flex
                direction="column"
                justify="center"
                align="center"
                minH="300px"
                gap={3}
              >
                <Spinner size="lg" color="blue.500" />
                <Text color="gray.500" fontWeight="medium">
                  Loading Rate History...
                </Text>
              </Flex>
          ) : rows.length === 0 ? (
            <Alert status="info" colorScheme="gray" borderRadius="lg">
              <AlertIcon />
              <AlertDescription>No rate history available yet.</AlertDescription>
            </Alert>
          ) : (
            <VStack spacing={3} align="stretch">
              {rows.map((entry) => (
                <Box
                  key={entry.id}
                  p={4}
                  border="1px solid"
                  borderColor={entry.status === "Active" ? "green.300" : borderColor}
                  borderRadius="lg"
                  bg={entry.status === "Active" ? "green.50" : "transparent"}
                  position="relative"
                  overflow="hidden"
                >
                  {entry.status === "Active" && (
                    <Box position="absolute" top={0} left={0} w="3px" h="full" bg="green.400" />
                  )}
                  <HStack justify="space-between" align="flex-start">
                    <VStack align="start" spacing={1}>
                      <HStack spacing={4}>
                        <Text fontWeight="600" fontSize="sm">
                          {entry.destination || entry.areaName} ({entry.areaPrefix})
                        </Text>
                        <Badge colorScheme={STATUS_COLOR[entry.status]} borderRadius="full" px="8px" py="1px" fontSize="10px">
                          {entry.status.toUpperCase()}
                        </Badge>
                      </HStack>

                      <Text fontSize="xs" color="gray.600">
                        Effective Date : {entry.effectiveDate}
                      </Text>
                      <HStack>
                      <Text fontSize="xs" color="gray.600">
                        Rate : 
                      </Text>
                      <Text fontSize="xs" color="gray.700" fontWeight={600}>{Number(entry.rate ?? 0).toFixed(5)} — Billing Cycle : {entry.initialIncrement}/
                        {entry.subsequentIncrement}</Text>
                      </HStack>
                       <Text fontSize="xs" color="gray.600">
                        File : {entry.fileReference || "Manual Update"}
                      </Text>
                      <Text fontSize="xs" color="gray.700">
                        Created At : {formatDateTimeLocal(entry.createdAt) || "-"}
                        {resolveUserName(userMap, entry.createdBy) &&
                          ` by ${resolveUserName(userMap, entry.createdBy)}`}
                      </Text>
                      <Text fontSize="xs" color="gray.700">
                        Updated At : {formatDateTimeLocal(entry.updatedAt) || "-"}
                        {resolveUserName(userMap, entry.updatedBy) &&
                          ` by ${resolveUserName(userMap, entry.updatedBy)}`}
                      </Text>
                    </VStack>

                    <IconButton
                      size="xs"
                      icon={<FiTrash2 />}
                      colorScheme="red"
                      variant="outline"
                      aria-label="Delete this rate entry"
                      onClick={() => onRequestDelete(entry)}
                    />
                  </HStack>
                </Box>
              ))}
            </VStack>
          )}
        </ModalBody>
      </ModalContent>
    </Modal>
  );
};

export default HistoryModal;