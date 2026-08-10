import React, { useState, useEffect } from "react";
import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalCloseButton,
  ModalBody,
  ModalFooter,
  VStack,
  HStack,
  FormControl,
  FormLabel,
  NumberInput,
  NumberInputField,
  NumberInputStepper,
  NumberIncrementStepper,
  NumberDecrementStepper,
  Text,
  Button,
  Box,
  Table,
  Thead,
  Tbody,
  Tr,
  Th,
  Td,
  TableContainer,
  useColorModeValue,
} from "@chakra-ui/react";
import { FiEdit, FiEdit2 } from "react-icons/fi";
import { MemoizedInput as Input } from "../../memoizedinput/memoizedinput";

const todayISO = () => new Date().toISOString().slice(0, 10);

const isRowValid = (draft) =>
  !!draft.areaName?.trim() &&
  !!draft.effectiveDate &&
  !Number.isNaN(parseFloat(draft.rate)) &&
  parseFloat(draft.rate) >= 0 &&
  parseFloat(draft.rate) <= 100 &&
  !Number.isNaN(parseInt(draft.initialIncrement, 10)) &&
  parseInt(draft.initialIncrement, 10) > 0 &&
  !Number.isNaN(parseInt(draft.subsequentIncrement, 10)) &&
  parseInt(draft.subsequentIncrement, 10) > 0;

/**
 * rows: array of the original rate rows being edited (length 1 for a single
 * row edit, length N for an "edit selected" batch). Each row keeps its own
 * editable fields — on save, one PATCH is issued per row against the same
 * single-row endpoint (no bulk endpoint involved).
 */
const EditRateModal = ({ isOpen, onClose, rows = [], onSave, loading }) => {
  const borderColor = useColorModeValue("gray.200", "gray.700");
  const [drafts, setDrafts] = useState([]);
  const isBatch = rows.length > 1;

  useEffect(() => {
    if (isOpen) {
      setDrafts(
        rows.map((row) => ({
          id: row.id,
          destination: row.destination,
          areaPrefix: row.areaPrefix,
          areaName: row.areaName || "",
          rate: row.rate !== undefined && row.rate !== null ? String(row.rate) : "0",
          initialIncrement:
            row.initialIncrement !== undefined && row.initialIncrement !== null
              ? String(row.initialIncrement)
              : "",
          subsequentIncrement:
            row.subsequentIncrement !== undefined && row.subsequentIncrement !== null
              ? String(row.subsequentIncrement)
              : "",
          effectiveDate: row.effectiveDate || todayISO(),
        })),
      );
    } else {
      setDrafts([]);
    }
  }, [isOpen, rows]);

  const updateDraft = (index, patch) => {
    setDrafts((prev) => prev.map((d, i) => (i === index ? { ...d, ...patch } : d)));
  };

  const allValid = drafts.length > 0 && drafts.every(isRowValid)

  const handleSaveClick = () => {
    if (!allValid) return;

    const finalizedRows = drafts.map((draft) => ({
      id: draft.id,
      areaName: draft.areaName.trim(),
      rate: parseFloat(draft.rate),
      initialIncrement: parseInt(draft.initialIncrement, 10),
      subsequentIncrement: parseInt(draft.subsequentIncrement, 10),
      effectiveDate: draft.effectiveDate,
    }));

    onSave(finalizedRows);
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} size={isBatch ? "3xl" : "md"} isCentered>
      <ModalOverlay backdropFilter="blur(1px)" />
      <ModalContent borderRadius="xl" overflow="hidden">
        <ModalHeader
          bg="blue.500"
          borderBottom="1px solid"
          borderColor={borderColor}
          fontSize="md"
          fontWeight="700"
          color="white"
        >
          {isBatch ? `Edit ${rows.length} Selected Rates` : "Edit Customer Rate"}
        </ModalHeader>
        <ModalCloseButton color="white" />
        <ModalBody py={5}>
          <VStack spacing={4} align="stretch">
            {isBatch && (
              <Text fontSize="xs" color="gray.500">
                Each row keeps its own rate, increments, and effective date —
                update only what needs to change per destination.
              </Text>
            )}

            {isBatch ? (
              <TableContainer maxH="360px" overflowY="auto" border="1px solid" borderColor={borderColor} borderRadius="md">
                <Table size="sm" variant="simple">
                  <Thead position="sticky" top={0} bg="gray.50" zIndex={1}>
                    <Tr>
                      <Th>Destination</Th>
                      <Th>Area Name</Th>
                      <Th isNumeric>Rate</Th>
                      <Th isNumeric>Initial</Th>
                      <Th isNumeric>Subsequent</Th>
                      <Th>Effective Date</Th>
                    </Tr>
                  </Thead>
                  <Tbody>
                    {drafts.map((draft, index) => (
                      <Tr key={draft.id}>
                        <Td whiteSpace="nowrap">
                          <Text fontSize="sm">{draft.destination || "—"}</Text>
                          <Text fontSize="xs" color="gray.500">{draft.areaPrefix}</Text>
                        </Td>
                        <Td minW="180px">
                          <Input
                            size="sm"
                            value={draft.areaName}
                            onChange={(e) => updateDraft(index, { areaName: e.target.value })}
                          />
                        </Td>
                        <Td minW="130px">
                          <NumberInput
                            size="sm"
                            value={draft.rate}
                            min={0}
                            max={100}
                            precision={5}
                            step={0.0001}
                            onChange={(v) => updateDraft(index, { rate: v })}
                          >
                            <NumberInputField />
                          </NumberInput>
                        </Td>
                        <Td minW="100px">
                          <NumberInput
                            size="sm"
                            value={draft.initialIncrement}
                            min={1}
                            step={1}
                            onChange={(v) => updateDraft(index, { initialIncrement: v })}
                          >
                            <NumberInputField />
                          </NumberInput>
                        </Td>
                        <Td minW="100px">
                          <NumberInput
                            size="sm"
                            value={draft.subsequentIncrement}
                            min={1}
                            step={1}
                            onChange={(v) => updateDraft(index, { subsequentIncrement: v })}
                          >
                            <NumberInputField />
                          </NumberInput>
                        </Td>
                        <Td minW="150px">
                        <Input
                          type="date"
                          size="sm"
                          value={draft.effectiveDate}
                          onChange={(e) => updateDraft(index, { effectiveDate: e.target.value })}
                        />
                       </Td>
                      </Tr>
                    ))}
                  </Tbody>
                </Table>
              </TableContainer>
            ) : (
              drafts[0] && (
                <>
                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                      Destination
                    </FormLabel>
                    <Input isDisabled size="sm" value={drafts[0].destination || ""} />
                  </FormControl>

                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                      Area Prefix
                    </FormLabel>
                    <Input isDisabled size="sm" value={drafts[0].areaPrefix || ""} />
                  </FormControl>

                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                      Area Name
                    </FormLabel>
                    <Input
                      size="sm"
                      value={drafts[0].areaName}
                      onChange={(e) => updateDraft(0, { areaName: e.target.value })}
                      placeholder="e.g., United States - Mobile"
                    />
                  </FormControl>

                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                      Rate (per minute)
                    </FormLabel>
                    <NumberInput
                      size="sm"
                      value={drafts[0].rate}
                      min={0}
                      max={100}
                      precision={5}
                      step={0.0001}
                      onChange={(v) => updateDraft(0, { rate: v })}
                    >
                      <NumberInputField />
                      <NumberInputStepper>
                        <NumberIncrementStepper />
                        <NumberDecrementStepper />
                      </NumberInputStepper>
                    </NumberInput>
                  </FormControl>

                  <HStack spacing={4} align="flex-start">
                    <FormControl>
                      <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                        Initial Increment
                      </FormLabel>
                      <NumberInput
                        size="sm"
                        value={drafts[0].initialIncrement}
                        min={1}
                        step={1}
                        onChange={(v) => updateDraft(0, { initialIncrement: v })}
                      >
                        <NumberInputField />
                        <NumberInputStepper>
                          <NumberIncrementStepper />
                          <NumberDecrementStepper />
                        </NumberInputStepper>
                      </NumberInput>
                    </FormControl>

                    <FormControl>
                      <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                        Subsequent Increment
                      </FormLabel>
                      <NumberInput
                        size="sm"
                        value={drafts[0].subsequentIncrement}
                        min={1}
                        step={1}
                        onChange={(v) => updateDraft(0, { subsequentIncrement: v })}
                      >
                        <NumberInputField />
                        <NumberInputStepper>
                          <NumberIncrementStepper />
                          <NumberDecrementStepper />
                        </NumberInputStepper>
                      </NumberInput>
                    </FormControl>
                  </HStack>
                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                      Effective Date
                    </FormLabel>
                    <Input
                      type="date"
                      size="sm"
                      value={drafts[0].effectiveDate}
                      onChange={(e) => updateDraft(0, { effectiveDate: e.target.value })}
                    />
                    <Text fontSize="xs" color="gray.500" mt={1}>
                      {drafts[0].effectiveDate && drafts[0].effectiveDate <= todayISO()
                        ? "Today or earlier — becomes active immediately."
                        : "A future date — stays pending until then."}
                    </Text>
                  </FormControl>
                </>
              )
            )}
          </VStack>
        </ModalBody>
        <ModalFooter borderTop="1px solid" borderColor={borderColor} gap={3}>
          <Button size="sm" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            colorScheme="blue"
            leftIcon={isBatch ? <FiEdit2 /> : <FiEdit2 />}
            onClick={handleSaveClick}
            isLoading={loading}
            loadingText="Saving..."
            isDisabled={!allValid}
            fontWeight="600"
          >
            {isBatch ? `Update ${rows.length} Rate${rows.length !== 1 ? "s" : ""}` : "Update Rate"}
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};

export default EditRateModal;