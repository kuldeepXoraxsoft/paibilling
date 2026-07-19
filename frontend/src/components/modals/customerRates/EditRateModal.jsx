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
  useColorModeValue,
} from "@chakra-ui/react";
import { FiSave } from "react-icons/fi";
import { MemoizedInput as Input } from "../../memoizedinput/memoizedinput";

/**
 * Single-row edit modal.
 *
 * Props:
 *  - isOpen, onClose, loading
 *  - editingRateData, setEditingRateData — holds destination/areaName/areaPrefix
 *    (plain text, safe to keep controlled directly against parent state)
 *  - onSave(finalizedRow) — modal builds the final row itself (parsing rate/
 *    increments from local input state) and hands it up; parent no longer
 *    needs to know about idx.
 *
 * NOTE on rate/initialIncrement/subsequentIncrement: these are kept as LOCAL
 * raw-string state inside this modal, synced from editingRateData only when
 * the modal opens (isOpen flips true). If we controlled the NumberInput
 * directly off a parsed numeric value in parent state, every keystroke would
 * immediately reformat the displayed text (Chakra's classic decimal-typing
 * bug — typing "0." collapses back to "0", dropping the trailing dot). By
 * keeping the raw string local and only parsing to a number on Save, typing
 * decimals works normally.
 */
const EditRateModal = ({
  isOpen,
  onClose,
  editingRateData,
  setEditingRateData,
  onSave,
  loading,
}) => {
  const borderColor = useColorModeValue("gray.200", "gray.700");

  const [rateInput, setRateInput] = useState("");
  const [initialIncrementInput, setInitialIncrementInput] = useState("");
  const [subsequentIncrementInput, setSubsequentIncrementInput] = useState("");

  // Reset local input state ONLY when the modal transitions open — not on
  // every editingRateData change (which happens on every keystroke for
  // destination/areaName/areaPrefix too, and would otherwise wipe out
  // whatever the user is mid-typing in the numeric fields).
  useEffect(() => {
    if (isOpen) {
      setRateInput(
        editingRateData.rate !== undefined && editingRateData.rate !== null
          ? String(editingRateData.rate)
          : "0",
      );
      setInitialIncrementInput(
        editingRateData.initialIncrement !== undefined &&
          editingRateData.initialIncrement !== null
          ? String(editingRateData.initialIncrement)
          : "",
      );
      setSubsequentIncrementInput(
        editingRateData.subsequentIncrement !== undefined &&
          editingRateData.subsequentIncrement !== null
          ? String(editingRateData.subsequentIncrement)
          : "",
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
  if (!isOpen) {
    setRateInput("");
    setInitialIncrementInput("");
    setSubsequentIncrementInput("");
  }
}, [isOpen]);

  const billingCyclePreview =
    initialIncrementInput !== "" && subsequentIncrementInput !== ""
      ? `${initialIncrementInput}/${subsequentIncrementInput}`
      : "—";

  const handleSaveClick = () => {

    if (!editingRateData.areaName?.trim())
        return;

    if (!editingRateData.areaPrefix?.trim())
        return;

    if (parseFloat(rateInput) < 0)
        return;

    if (parseInt(initialIncrementInput) <= 0)
        return;

    if (parseInt(subsequentIncrementInput) <= 0)
        return;
    const parsedRate = parseFloat(rateInput);
    const parsedInitial = parseInt(initialIncrementInput, 10);
    const parsedSubsequent = parseInt(subsequentIncrementInput, 10);

    const finalizedRow = {
      ...editingRateData,
      rate: Number.isNaN(parsedRate) ? 0 : parsedRate,
      initialIncrement: Number.isNaN(parsedInitial) ? 60 : parsedInitial,
      subsequentIncrement: Number.isNaN(parsedSubsequent)
        ? 60
        : parsedSubsequent,
    };
    if (parseFloat(rateInput) > 100) {
    return;
}

    onSave(finalizedRow);
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="md" isCentered>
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
          Edit Customer Rate
        </ModalHeader>
        <ModalCloseButton color="white" />
        <ModalBody py={5}>
          <VStack spacing={4} align="stretch">
            <FormControl>
              <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                Destination
              </FormLabel>
              <Input
                isReadOnly
                size="sm"
                value={editingRateData.destination || ""}
                onChange={(e) =>
                  setEditingRateData((p) => ({
                    ...p,
                    destination: e.target.value,
                  }))
                }
                placeholder="e.g., US-001"
              />
            </FormControl>
            <Text
                  fontSize="xs"
                  color="gray.500"
              >
              Destination cannot be modified because it is used as the unique identifier.
              </Text>

            <FormControl>
              <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                Area Name
              </FormLabel>
              <Input
                size="sm"
                value={editingRateData.areaName || ""}
                onChange={(e) =>
                  setEditingRateData((p) => ({
                    ...p,
                    areaName: e.target.value,
                  }))
                }
                placeholder="e.g., United States - Mobile"
              />
            </FormControl>

            <FormControl>
              <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                Area Prefix
              </FormLabel>
              <Input
                size="sm"
                value={editingRateData.areaPrefix || ""}
                onChange={(e) =>
                  setEditingRateData((p) => ({
                    ...p,
                    areaPrefix: e.target.value,
                  }))
                }
                placeholder="e.g., 3245"
              />
            </FormControl>

            <FormControl>
              <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                Rate (per minute)
              </FormLabel>
              <NumberInput
                size="sm"
                value={rateInput}
                min={0}
                precision={5}
                step={0.0001}
                onChange={(valueString) => setRateInput(valueString)}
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
                  value={initialIncrementInput}
                  min={0}
                  step={1}
                  onChange={(valueString) => setInitialIncrementInput(valueString)}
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
                  value={subsequentIncrementInput}
                  min={0}
                  step={1}
                  onChange={(valueString) => setSubsequentIncrementInput(valueString)}
                >
                  <NumberInputField />
                  <NumberInputStepper>
                    <NumberIncrementStepper />
                    <NumberDecrementStepper />
                  </NumberInputStepper>
                </NumberInput>
              </FormControl>
            </HStack>
          </VStack>
        </ModalBody>
        <ModalFooter borderTop="1px solid" borderColor={borderColor} gap={3}>
          <Button size={"sm"} variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            colorScheme="blue"
            leftIcon={<FiSave />}
            onClick={handleSaveClick}
            isLoading={loading}
            loadingText="Saving..."
            fontWeight="600"
          >
            Update Rate
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};

export default EditRateModal;