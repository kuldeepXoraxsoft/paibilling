import React, { useMemo } from "react";
import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalBody,
  ModalFooter,
  VStack,
  HStack,
  Text,
  Button,
  Badge,
  Box,
  Table,
  Thead,
  Tbody,
  Tr,
  Th,
  Td,
  TableContainer,
  useColorModeValue,
  ModalCloseButton,
} from "@chakra-ui/react";
import { FiAlertTriangle } from "react-icons/fi";
import DataTable from "../../DataTable";

const RowErrorsModal = ({ isOpen, onClose, record }) => {
  const borderColor = useColorModeValue("gray.200", "gray.700");
  const rowErrors = record?.rowErrors || [];

 const columns = useMemo(
  () => [
    {
      key: "rowNumber",
      header: "Row",
      minWidth: "80px",
      render: (value) => (
        <Text fontSize="sm" >
          {value ?? "—"}
        </Text>
      ),
    },
    {
      key: "areaPrefix",
      header: "Area Prefix",
      minWidth: "80px",
      render: (value) => (
        <Text fontSize="sm">
          {value || "—"}
        </Text>
      ),
    },
    {
      key: "message",
      header: "Reason",
      minWidth: "250px",
      render: (value) => (
        <Text fontSize="sm" color="red.600" whiteSpace="normal">
          {value || "Unknown error"}
        </Text>
      ),
    },
  ],
  []
);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="xl"
      isCentered
      closeOnOverlayClick={false}
    >
      <ModalOverlay backdropFilter="blur(1px)" />
      <ModalContent borderRadius="xl" overflow="hidden">
        <ModalHeader
          bg="red.500"
          borderBottom="1px solid"
          borderColor={borderColor}
          fontSize="md"
          fontWeight="600"
          color="white"
        >
          <HStack spacing={2}>
            <FiAlertTriangle />
            <Text>Rows That Failed to Apply</Text>
          </HStack>
        </ModalHeader>
        <ModalCloseButton color={"white"}/>
        <ModalBody py={5}>
          <VStack spacing={4} align="stretch">
            {record && (
              <HStack spacing={2} flexWrap="wrap">
                <Text fontSize="sm" color="gray.600">
                  <b>File:</b> {record.originalFileName || "—"}
                </Text>
                <Text fontSize="sm" color="gray.600">
                  <b>Account:</b> {record.accountName || "—"}
                </Text>
                <Text fontSize="sm" color="gray.600">
                  <b>Trunk:</b> {record.trunk || "—"}
                </Text>
              </HStack>
            )}

            <HStack spacing={3}>
              <Badge colorScheme="green" borderRadius="full" px="10px" py="2px">
                {record?.createdCount ?? 0} applied
              </Badge>
              <Badge colorScheme="gray" borderRadius="full" px="10px" py="2px">
                {record?.unchangedCount ?? 0} unchanged
              </Badge>
              <Badge colorScheme="red" borderRadius="full" px="10px" py="2px">
                {rowErrors.length} failed
              </Badge>
            </HStack>

           {rowErrors.length === 0 ? (
              <Text fontSize="sm" color="gray.500">
                No row-level error details were recorded for this upload.
              </Text>
            ) : (
              <DataTable
                columns={columns}
                data={rowErrors}
                actions={false}
                rowActions={false}
                compact
                striped
                serverPagination={false}
                height="360px"
                emptyMessage="No row errors found"
                isPaginationDisabled={rowErrors.length <= 10}
              />
            )}

            <Box bg="orange.50" border="1px solid" borderColor="orange.200" borderRadius="md" p={3}>
              <Text fontSize="xs" color="orange.700">
                These rows were skipped — the rest of the file was applied normally.
                Fix the issues above in your source sheet and re-upload. only the corrected rows or new rows will be applied.
              </Text>
            </Box>
          </VStack>
        </ModalBody>
      </ModalContent>
    </Modal>
  );
};

export default RowErrorsModal;