import React, { useState } from "react";
import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalFooter,
  ModalBody,
  ModalCloseButton,
  Stack,
  Badge,
  Button,
  VStack,
  FormControl,
  FormLabel,
  Heading,
  Text,
  Box,
  HStack,
  NumberInput,
  NumberInputField,
  NumberInputStepper,
  NumberIncrementStepper,
  NumberDecrementStepper,
} from "@chakra-ui/react";
import { recordPayment } from "../../../utils/api";
import { toDateInput } from "../../../utils/dateInput";
import {
  MemoizedInput as Input,
  MemoizedSelect as Select,
  MemoizedSearchSelect as SearchSelect,
} from "../../memoizedinput/memoizedinput";
import useNotify from "../../../utils/notify";
const BLANK_FORM = {
  amount: "",
  paymentDirection: "inbound",
  paymentMethod: "bank_transfer",
  paymentReference: "",
  notes: "",
  topupDate: toDateInput(new Date()),
};

const TopupModal = ({ isOpen, onClose, account, onTopupSuccess, customers = [] }) => {
  const isStandaloneMode = !account; // true when opened from Payments page

  const toast = useNotify();
  const [isLoading, setIsLoading] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [form, setForm] = useState(BLANK_FORM);

  // Resolve which account is active
  const activeAccount = isStandaloneMode
    ? customers.find(
        (c) =>
          String(c.accountId) ===
          String(selectedCustomerId),
      ) ?? null
    : account;

  const set = (field, value) => setForm((prev) => ({ ...prev, [field]: value }));

  const handleInputChange = (e) => set(e.target.name, e.target.value);

  const handleClose = () => {
    setSelectedCustomerId("");
    setForm(BLANK_FORM);
    onClose();
  };

  const handleSubmit = async () => {
    if (!activeAccount) {
      toast({ title: "Please select an account", status: "error", duration: 3000, isClosable: true });
      return;
    }

    const numericAmount = parseFloat(form.amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      toast({ title: "Please enter a valid amount", status: "error", duration: 3000, isClosable: true });
      return;
    }

    if (!form.paymentMethod) {
      toast({ title: "Please select a payment method", status: "error", duration: 3000, isClosable: true });
      return;
    }

    // if (!form.paymentReference.trim()) {
    //   toast({ title: "Please provide a payment reference or transaction ID", status: "error", duration: 3000, isClosable: true });
    //   return;
    // }

    const topupTimestamp = new Date(form.topupDate).getTime();
    if (!Number.isFinite(topupTimestamp)) {
      toast({ title: "Please select a valid payment date", status: "error", duration: 3000, isClosable: true });
      return;
    }

    setIsLoading(true);
    try {
      const payload = {
        customerId: activeAccount.accountId,
        amount: numericAmount,
        paymentDirection: form.paymentDirection,  // "inbound" | "outbound"
        paymentMethod: form.paymentMethod,
        paymentReference: form.paymentReference.trim(),
        notes: form.notes.trim() || "",
        topupDate: topupTimestamp,
      };

      const response = await recordPayment(payload);

      if (response.success) {
        toast({
          title: "Payment recorded successfully",
          status: "success",
          duration: 3000,
          isClosable: true,
        });
        setSelectedCustomerId("");
        setForm(BLANK_FORM);
        onTopupSuccess(response.newBalance);
        onClose();
      }
    } catch (err) {
      toast({
        title: "Failed to record payment",
        description: err.message,
        status: "error",
        duration: 4000,
        isClosable: true,
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      size="lg"
      scrollBehavior="inside"
      closeOnOverlayClick={!isLoading}
    >
      <ModalOverlay />
      <ModalContent>
        {/* Header */}
        <ModalHeader bg="blue.500" color="white" borderTopRadius="md" pr={12}>
          <Stack spacing={1}>
            <Heading fontWeight={600} size="md">Record Payment</Heading>
            {activeAccount && (
              <Stack
                direction={{ base: "column", md: "row" }}
                spacing={2}
                align={{ base: "start", md: "flex-end" }}
              >
                <Text fontSize="sm" color="blue.50" fontWeight="600">
                  {activeAccount.accountName}
                </Text>
                <Badge
                  borderRadius="full"
                  px="8px"
                  py="2px"
                  fontWeight="500"
                  fontSize="11px"
                  colorScheme={
                    activeAccount.accountRole === "customer"
                      ? "green"
                      : activeAccount.accountRole === "vendor"
                        ? "blue"
                        : activeAccount.accountRole === "both"
                          ? "purple"
                          : "gray"
                  }
                  textTransform="none"
                >
                  {activeAccount.accountRole === "customer"
                    ? "Customer"
                    : activeAccount.accountRole === "vendor"
                      ? "Vendor"
                      : "Bilateral"}
                </Badge>
                <Badge
                  colorScheme={activeAccount.billingType === "postpaid" ? "orange" : "green"}
                  borderRadius="full"
                  px="8px"
                  py="2px"
                  fontWeight="500"
                  fontSize="11px"
                  textTransform="none"
                >
                  {activeAccount.billingType === "postpaid" ? "Postpaid" : "Prepaid"}
                </Badge>
                <Text fontSize="sm" color="blue.50">
                  Balance: ${parseFloat(activeAccount.balance || 0).toFixed(2)}
                </Text>
              </Stack>
            )}
          </Stack>
        </ModalHeader>
        <ModalCloseButton color="white" isDisabled={isLoading} />

        {/* Body */}
        <ModalBody py={6} maxH="70vh" overflowY="auto">
          <VStack spacing={4} align="stretch">

            {/* Account selector — standalone mode only (Payments page) */}
            {isStandaloneMode && (
              <FormControl isRequired>
                <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                  Account
                </FormLabel>
                <SearchSelect
                  name="accountSearch"
                  placeholder="Search account..."
                  bg="gray.100"
                  data={
                    selectedCustomerId
                      ? customers.find(
                          (c) => String(c.accountId) === String(selectedCustomerId),
                        )?.accountName || ""
                      : ""
                  }
                  disabled={isLoading}
                  options={customers.map((c) => c.accountName)}
                  onSelect={(e) => {
                    const label = e.target.value;
                    const match = customers.find((c) => c.accountName === label);
                    setSelectedCustomerId(match ? match.accountId : "");
                  }}
                />
              </FormControl>
            )}

            {/* Payment Direction */}
            <FormControl isRequired>
              <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                Payment Direction
              </FormLabel>
                <Select
                  size="sm"
                  value={form.paymentDirection}
                  onChange={(e) => set("paymentDirection", e.target.value)}
                  isDisabled={isLoading}
                >
                  <option value="inbound">Inbound (Payment Received)</option>
                  <option value="outbound">Outbound (Payment Sent)</option>
                </Select>
            </FormControl>

            {/* Amount */}
            <FormControl isRequired>
              <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                Amount
              </FormLabel>
              <NumberInput
                value={form.amount}
                onChange={(val) => set("amount", val)}
                min={0}
                step={0.01}
                isDisabled={isLoading}
              >
                <NumberInputField placeholder="Enter payment amount" />
                <NumberInputStepper>
                  <NumberIncrementStepper />
                  <NumberDecrementStepper />
                </NumberInputStepper>
              </NumberInput>
            </FormControl>

            {/* Payment Date */}
            <FormControl isRequired>
              <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                Payment Date
              </FormLabel>
              <Input
                size="sm"
                type="date"
                name="topupDate"
                value={form.topupDate}
                onChange={handleInputChange}
                isDisabled={isLoading}
              />
            </FormControl>

            {/* Payment Method */}
            <FormControl isRequired>
              <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                Payment Method
              </FormLabel>
              <Select
                size="sm"
                name="paymentMethod"
                value={form.paymentMethod}
                onChange={handleInputChange}
                isDisabled={isLoading}
              >
                <option value="bank_transfer">Bank Transfer</option>
                <option value="usdt">USDT</option>
                <option value="cash">Cash</option>
                <option value="cheque">Cheque</option>
                <option value="credit_card">Credit Card</option>
                <option value="other">Other</option>
              </Select>
            </FormControl>

            

            {/* Summary */}
            {form.amount && parseFloat(form.amount) > 0 && (
              <Box
                bg={form.paymentDirection === "inbound" ? "green.50" : "red.50"}
                border="1px solid"
                borderColor={
                  form.paymentDirection === "inbound" ? "green.200" : "red.200"
                }
                p={3}
                borderRadius="md"
              >
                <HStack justify="space-between">
                  <Text fontSize="sm" color="gray.600">
                    {form.paymentDirection === "inbound"
                      ? "Amount to be credited to account"
                      : "Amount recorded only (no balance change)"}
                  </Text>
                  <Text
                    fontSize="md"
                    fontWeight="700"
                    color={
                      form.paymentDirection === "inbound"
                        ? "green.600"
                        : "red.600"
                    }
                  >
                    ${parseFloat(form.amount || 0).toFixed(2)}
                  </Text>
                </HStack>
              </Box>
            )}

          </VStack>
        </ModalBody>

        {/* Footer */}
        <ModalFooter gap={3} pt={4} borderTop="1px solid" borderTopColor="gray.200">
          <Button variant="outline" size="sm" onClick={handleClose} isDisabled={isLoading}>
            Cancel
          </Button>
          <Button
            size="sm"
            colorScheme="blue"
            onClick={handleSubmit}
            isLoading={isLoading}
            loadingText="Recording..."
            isDisabled={
              isLoading ||
              !activeAccount ||
              !form.amount ||
              parseFloat(form.amount) <= 0
            }
          >
            Record Payment
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};

export default TopupModal;