import React, { useState, useEffect } from "react";

import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalFooter,
  ModalBody,
  ModalCloseButton,
  Button,
  VStack,
  FormControl,
  FormLabel,
  FormHelperText,
  Heading,
  Text,
  Flex,
  Box,
  HStack,
  Badge,
  Divider,
} from "@chakra-ui/react";
import { toDateInput } from "../../../utils/dateInput";
import {
  MemoizedInput as Input,
} from "../../memoizedinput/memoizedinput";

const MarkAsPaidModal = ({
  isOpen,
  onClose,
  invoice,          // the vendor invoice row
  onConfirm,        // async (payload) => void — called with { creditNoteAmount, paymentDate, notes }
  isSubmitting = false,
}) => {
  const [creditNoteAmount, setCreditNoteAmount] = useState("0");
  const [paymentDate, setPaymentDate] = useState(toDateInput(new Date()));
  const [notes, setNotes] = useState("");

  // Reset form whenever the modal opens for a (possibly different) invoice
  useEffect(() => {
    if (isOpen) {
      setCreditNoteAmount(String(invoice?.creditNoteAmount ?? "0"));
      setPaymentDate(toDateInput(new Date()));
      setNotes("");
    }
  }, [isOpen, invoice]);

  const grandTotal = Number(invoice?.grandTotal || 0);
  const creditNote = Math.min(
    Math.max(Number(creditNoteAmount) || 0, 0),
    grandTotal,
  );
  const payableAmount = Math.max(0, grandTotal - creditNote);
  const currency = invoice?.currency || "USD";

  const handleClose = () => {
    if (!isSubmitting) onClose();
  };

  const handleConfirm = () => {
    onConfirm({
      creditNoteAmount: creditNote,
      paymentDate,
      notes: notes.trim() || undefined,
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      size="md"
      isCentered
      closeOnOverlayClick={!isSubmitting}
    >
      <ModalOverlay />
      <ModalContent>
        <ModalHeader bg="blue.500" color="white" borderTopRadius="md" pr={12}>
          <Heading size="md">Mark as Paid</Heading>
          {invoice && (
            <Text fontSize="sm" color="blue.100" mt={1} fontWeight="400">
              {invoice.invoiceNumber} ·{" "}
              {invoice.vendor?.accountName || invoice.vendorCode}
            </Text>
          )}
        </ModalHeader>
        <ModalCloseButton color="white" isDisabled={isSubmitting} />

        <ModalBody py={6}>
          <VStack spacing={4} align="stretch">
            {/* Invoice amount summary */}
            <Box
              p={3}
              bg="gray.50"
              border="1px solid"
              borderColor="gray.200"
              borderRadius="md"
            >
              <HStack justify="space-between">
                <Text fontSize="sm" color="gray.600">
                  Invoice Grand Total
                </Text>
                <Text fontSize="sm" fontWeight="600">
                  {currency} {grandTotal.toFixed(4)}
                </Text>
              </HStack>
            </Box>

            {/* Credit Note */}
            <FormControl>
              <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                Credit Note Amount
              </FormLabel>
              <Input
                type="number"
                min={0}
                max={grandTotal}
                step="0.01"
                placeholder="0.00"
                value={creditNoteAmount}
                onChange={(e) => setCreditNoteAmount(e.target.value)}
                isDisabled={isSubmitting}
              />
              <FormHelperText fontSize="xs" color="gray.500">
                Enter 0 if no credit note applies. Cannot exceed invoice total.
              </FormHelperText>
            </FormControl>

            {/* Payment date — stored on invoice for reference, no payment record */}
            <FormControl isRequired>
              <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                Payment Date
              </FormLabel>
              <Input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                isDisabled={isSubmitting}
              />
            </FormControl>

            
            {/* Settlement summary */}
            <Box
              bg="linear-gradient(180deg, #F0FFF4 0%, #E6FFED 100%)"
              border="1px solid"
              borderColor="blue.200"
              borderRadius="lg"
              p={4}
            >
              <VStack align="stretch" spacing={2}>
                <Text
                  fontSize="xs"
                  fontWeight="700"
                  color="blue.700"
                  textTransform="uppercase"
                  letterSpacing="0.5px"
                >
                  Settlement Summary
                </Text>

                <HStack justify="space-between">
                  <Text fontSize="sm" color="gray.600">Invoice Amount</Text>
                  <Text fontSize="sm" fontWeight="600">
                    {currency} {grandTotal.toFixed(4)}
                  </Text>
                </HStack>

                <HStack justify="space-between">
                  <Text fontSize="sm" color="gray.600">Credit Note</Text>
                  <Badge
                    colorScheme={creditNote > 0 ? "orange" : "gray"}
                    borderRadius="full"
                    px={2}
                    py={1}
                  >
                    {currency} {creditNote.toFixed(4)}
                  </Badge>
                </HStack>

                <Divider borderColor="blue.200" />

                <Flex justify="space-between" align="center">
                  <Box>
                    <Text
                      fontSize="xs"
                      color="gray.500"
                      textTransform="uppercase"
                      fontWeight="600"
                    >
                      Actually Paid
                    </Text>
                    <Text fontSize="xs" color="gray.500">
                      Final settlement amount
                    </Text>
                  </Box>
                  <Text fontSize="xl" fontWeight="700" color="blue.600">
                    {currency} {payableAmount.toFixed(4)}
                  </Text>
                </Flex>
              </VStack>
            </Box>
          </VStack>
        </ModalBody>

        <ModalFooter gap={3} borderTop="1px solid" borderTopColor="gray.200">
          <Button
            variant="outline"
            size="sm"
            onClick={handleClose}
            isDisabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            size="sm"
            colorScheme="blue"
            onClick={handleConfirm}
            isLoading={isSubmitting}
            loadingText="Saving..."
            isDisabled={isSubmitting || !paymentDate}
          >
            Mark as Paid
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};

export default MarkAsPaidModal;
