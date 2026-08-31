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
  Alert,
  AlertIcon,
  AlertDescription,
} from "@chakra-ui/react";
import { FiEdit2 } from "react-icons/fi";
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

// ── Common-mode draft doesn't touch areaName (that's per-destination and
// wouldn't make sense applied identically to every selected row). ────────
const isCommonDraftValid = (draft) =>
  !!draft.effectiveDate &&
  !Number.isNaN(parseFloat(draft.rate)) &&
  parseFloat(draft.rate) >= 0 &&
  parseFloat(draft.rate) <= 100 &&
  !Number.isNaN(parseInt(draft.initialIncrement, 10)) &&
  parseInt(draft.initialIncrement, 10) > 0 &&
  !Number.isNaN(parseInt(draft.subsequentIncrement, 10)) &&
  parseInt(draft.subsequentIncrement, 10) > 0;

/**
 * rows: array of the original rate rows being edited.
 *
 * applyMode:
 *   - "individual" (default) — each row keeps its own editable fields; on
 *     save, calls `onSave(finalizedRows)` — one PATCH per row, unchanged
 *     from the original behavior.
 *   - "common" — ONE set of fields (rate, initialIncrement,
 *     subsequentIncrement, effectiveDate) gets applied identically to every
 *     row in `rows`. The rows themselves render as a read-only reference
 *     list so the user can see what's about to change. On save, calls
 *     `onBulkSave({ rateIds, fields, effectiveDate })`.
 */
const EditRateModal = ({
  isOpen,
  onClose,
  rows = [],
  onSave,
  onBulkSave,
  loading,
  applyMode = "individual",
  bulkTargetCount,
}) => {
  const borderColor = useColorModeValue("gray.200", "gray.700");
  const [drafts, setDrafts] = useState([]);
  const [commonDraft, setCommonDraft] = useState({
    rate: "0",
    initialIncrement: "60",
    subsequentIncrement: "60",
    effectiveDate: todayISO(),
  });
  const isCommon = applyMode === "common";
  const isBatch = rows.length > 1;

   const targetCount = bulkTargetCount ?? rows.length;
   const isAllMode = isCommon && rows.length === 0 && targetCount > 0;

  useEffect(() => {
    if (!isOpen) {
      setDrafts([]);
      return;
    }

    if (isCommon) {
      setCommonDraft({
        rate: "0",
        initialIncrement: "60",
        subsequentIncrement: "60",
        effectiveDate: todayISO(),
      });
      return;
    }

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, rows, isCommon]);

  const updateDraft = (index, patch) => {
    setDrafts((prev) => prev.map((d, i) => (i === index ? { ...d, ...patch } : d)));
  };

  const updateCommonDraft = (patch) => setCommonDraft((prev) => ({ ...prev, ...patch }));

  const allValid = isCommon
    ? isCommonDraftValid(commonDraft)
    : drafts.length > 0 && drafts.every(isRowValid);

  const handleSaveClick = () => {
    if (!allValid) return;

    if (isCommon) {
      onBulkSave({
        rateIds: rows.map((r) => r.id),
        fields: {
          rate: parseFloat(commonDraft.rate),
          initialIncrement: parseInt(commonDraft.initialIncrement, 10),
          subsequentIncrement: parseInt(commonDraft.subsequentIncrement, 10),
        },
        effectiveDate: commonDraft.effectiveDate,
      });
      return;
    }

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
    <Modal isOpen={isOpen} onClose={onClose} size={isCommon || isBatch ? "3xl" : "md"} isCentered>
      <ModalOverlay backdropFilter="blur(1px)" />
      <ModalContent borderRadius="xl" overflow="hidden">
        <ModalHeader
          bg="blue.500"
          borderBottom="1px solid"
          borderColor={borderColor}
          fontSize="md"
          fontWeight="600"
          color="white"
        >
          {isCommon
            ? `Bulk Update — Apply Same Values to ${rows.length} Rate${rows.length !== 1 ? "s" : ""}`
            : isBatch
              ? `Edit ${rows.length} Selected Rates`
              : "Edit Customer Rate"}
        </ModalHeader>
        <ModalCloseButton color="white" />
        <ModalBody py={5}>
          <VStack spacing={4} align="stretch">
            {isCommon ? (
              <>
                <FormControl isRequired>
                  <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                    Rate (per minute)
                  </FormLabel>
                  <NumberInput
                    size="sm"
                    value={commonDraft.rate}
                    min={0}
                    max={100}
                    precision={5}
                    step={0.0001}
                    onChange={(v) => updateCommonDraft({ rate: v })}
                  >
                    <NumberInputField />
                    <NumberInputStepper>
                      <NumberIncrementStepper />
                      <NumberDecrementStepper />
                    </NumberInputStepper>
                  </NumberInput>
                </FormControl>

                <HStack spacing={4} align="flex-start">
                  <FormControl isRequired>
                    <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                      Initial Increment
                    </FormLabel>
                    <NumberInput
                      size="sm"
                      value={commonDraft.initialIncrement}
                      min={1}
                      step={1}
                      onChange={(v) => updateCommonDraft({ initialIncrement: v })}
                    >
                      <NumberInputField />
                      <NumberInputStepper>
                        <NumberIncrementStepper />
                        <NumberDecrementStepper />
                      </NumberInputStepper>
                    </NumberInput>
                  </FormControl>

                  <FormControl isRequired>
                    <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                      Subsequent Increment
                    </FormLabel>
                    <NumberInput
                      size="sm"
                      value={commonDraft.subsequentIncrement}
                      min={1}
                      step={1}
                      onChange={(v) => updateCommonDraft({ subsequentIncrement: v })}
                    >
                      <NumberInputField />
                      <NumberInputStepper>
                        <NumberIncrementStepper />
                        <NumberDecrementStepper />
                      </NumberInputStepper>
                    </NumberInput>
                  </FormControl>
                </HStack>

                <FormControl isRequired>
                  <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                    Effective Date
                  </FormLabel>
                  <Input
                    type="date"
                    size="sm"
                    value={commonDraft.effectiveDate}
                    onChange={(e) => updateCommonDraft({ effectiveDate: e.target.value })}
                  />
                  <Text fontSize="xs" color="gray.500" mt={1}>
                    {commonDraft.effectiveDate && commonDraft.effectiveDate <= todayISO()
                      ? "Today or earlier — becomes active immediately for all rows below."
                      : "A future date — stays pending until then for all rows below."}
                  </Text>
                </FormControl>

                <Box>
                  <Text fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                    Applies to
                  </Text>
                  {rows.length > 0 ? (
                  <TableContainer maxH="240px" overflowY="auto" border="1px solid" borderColor={borderColor} borderRadius="md">
                    <Table size="sm" variant="simple">
                      <Thead position="sticky" top={0} bg="gray.50" zIndex={1}>
                        <Tr>
                          <Th>Destination</Th>
                          <Th>Area Prefix</Th>
                          <Th isNumeric>Current Rate</Th>
                        </Tr>
                      </Thead>
                      <Tbody>
                        {rows.map((row) => (
                          <Tr key={row.id}>
                            <Td whiteSpace="nowrap">
                              <Text fontSize="sm">{row.destination || row.areaName || "—"}</Text>
                            </Td>
                            <Td>
                              <Text fontSize="sm" color="gray.600">{row.areaPrefix}</Text>
                            </Td>
                            <Td isNumeric>
                              <Text fontSize="sm" fontVariantNumeric="tabular-nums">
                                {Number(row.rate ?? 0).toFixed(5)}
                              </Text>
                            </Td>
                          </Tr>
                        ))}
                      </Tbody>
                    </Table>
                  </TableContainer>
                  ) : (
                  <Alert status="info" borderRadius="md" fontSize="sm">
                    <AlertIcon />
                    <AlertDescription>
                      This will apply to all {targetCount} destination{targetCount !== 1 ? "s" : ""} matching your
                      current filters — a per-row preview isn't available in this mode.
                    </AlertDescription>
                  </Alert>
                )} 
                </Box>
              </>
            ) : isBatch ? (
              <>
                <Text fontSize="xs" color="gray.500">
                  Each row keeps its own rate, increments, and effective date —
                  update only what needs to change per destination.
                </Text>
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
              </>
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
            leftIcon={<FiEdit2 />}
            onClick={handleSaveClick}
            isLoading={loading}
            loadingText="Saving..."
            isDisabled={!allValid}
            fontWeight="600"
          >
            {isCommon
              ? `Apply to ${rows.length} Rate${rows.length !== 1 ? "s" : ""}`
              : isBatch
                ? `Update ${rows.length} Rate${rows.length !== 1 ? "s" : ""}`
                : "Update Rate"}
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};

export default EditRateModal;