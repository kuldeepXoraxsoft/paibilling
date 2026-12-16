import React from "react";
import {
  Box,
  Heading,
  VStack,
  Text,
  Button,
  HStack,
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalFooter,
  ModalBody,
  ModalCloseButton,
  FormControl,
  FormLabel,
  Alert,
  AlertIcon,
  FormErrorMessage,
  AlertTitle,
  AlertDescription,
} from "@chakra-ui/react";
import { FiFileText } from "react-icons/fi";
import {
  MemoizedInput as Input,
  MemoizedSelect as Select,
  MemoizedSearchSelect as SearchSelect,
} from "../../memoizedinput/memoizedinput";
import {
  calculateNextBillingDate,
  currentBillingPeriodWindow,
  getAutoLastBillingDate,
} from "../../../utils/billingDateUtils";

const pad2 = (value) => String(value).padStart(2, "0");

const toLocalDateInputValue = (value) => {
  if (!value) return "";

  const source =
    value instanceof Date
      ? value
      : new Date(String(value).slice(0, 10) + "T00:00:00");
  if (Number.isNaN(source.getTime())) return "";

  return `${source.getFullYear()}-${pad2(source.getMonth() + 1)}-${pad2(source.getDate())}`;
};

const getCustomerLabel = (customer) => {
  if (!customer) return "";
  const code = customer.customerCode || customer.gatewayId;
  const bilateralTag = customer.accountRole === "both" ? " [Bilateral]" : "";
  return `${customer.accountName} (${code})${bilateralTag}`;
};

const GenerateInvoiceModal = ({
  isOpen,
  onClose,
  generateForm,
  setGenerateForm,
  customers,
  onGenerate,
  isSubmitting = false,
}) => {

  const customerOptions = customers.filter(
    (c) => c.accountRole === "customer" || c.accountRole === "both",
  );

  const buildBillingPeriodValues = (selectedAccount) => {
    const billingCycle = selectedAccount?.billingCycle || "monthly";
    const customerLastBillingDate =
      selectedAccount?.customerLastBillingDate ||
      selectedAccount?.lastbillingdate ||
      "";
    const customerNextBillingDate =
      selectedAccount?.customerNextBillingDate ||
      selectedAccount?.nextbillingdate ||
      "";

    if (customerLastBillingDate) {
      const window = currentBillingPeriodWindow(
        customerLastBillingDate,
        billingCycle,
      );
      return {
        periodStart: window.periodStart || "",
        periodEnd: window.periodEnd || "",
      };
    }

    if (customerNextBillingDate) {
      const fallbackLastBillingDate = getAutoLastBillingDate(
        billingCycle,
        selectedAccount?.billingStartDate ||
          selectedAccount?.createdAt ||
          new Date(),
      );
      const window = currentBillingPeriodWindow(
        fallbackLastBillingDate,
        billingCycle,
      );
      return {
        periodStart: window.periodStart || "",
        periodEnd: window.periodEnd || customerNextBillingDate,
      };
    }

    const referenceDate =
      selectedAccount?.billingStartDate ||
      selectedAccount?.createdAt ||
      new Date();
    const fallbackLastBillingDate = getAutoLastBillingDate(
      billingCycle,
      referenceDate,
    );
    const window = currentBillingPeriodWindow(
      fallbackLastBillingDate,
      billingCycle,
    );
    return {
      periodStart: window.periodStart || "",
      periodEnd:
        window.periodEnd ||
        calculateNextBillingDate(fallbackLastBillingDate, billingCycle) ||
        "",
    };
  };

  const getAccountSelectionValue = (account) => {
    return String(
      account.gatewayId || account.customerCode || account.accountId || "",
    );
  };

  const getSelectedAccount = (selectionValue) => {
    const normalizedSelectionValue = String(selectionValue || "");

    return customers.find((account) => {
      // Only show customers
      if (
        !(account.accountRole === "customer" || account.accountRole === "both")
      ) {
        return false;
      }
      return getAccountSelectionValue(account) === normalizedSelectionValue;
    });
  };

  const handleAccountChange = (selectionValue) => {
    const selectedAccount = getSelectedAccount(selectionValue);

    if (!selectedAccount) {
      setGenerateForm((prev) => ({
        ...prev,
        customerId: selectionValue,
        periodStart: "",
        periodEnd: "",
      }));
      return;
    }

    const { periodStart, periodEnd } =
      buildBillingPeriodValues(selectedAccount);

    setGenerateForm((prev) => ({
      ...prev,
      customerId: selectionValue,
      periodStart,
      periodEnd,
    }));
  };

  React.useEffect(() => {
    if (!generateForm.customerId || customers.length === 0) return;

    const selectedAccount = getSelectedAccount(generateForm.customerId);
    if (!selectedAccount) return;

    const nextValues = buildBillingPeriodValues(selectedAccount);

    if (
      nextValues.periodStart === generateForm.periodStart &&
      nextValues.periodEnd === generateForm.periodEnd
    ) {
      return;
    }

    setGenerateForm((prev) => ({
      ...prev,
      ...nextValues,
    }));
  }, [
    customers,
    generateForm.customerId,
    generateForm.periodStart,
    generateForm.periodEnd,
    setGenerateForm,
  ]);

  // Validation helper: check if period end date is not greater than today
  const getTodayDate = () => toLocalDateInputValue(new Date());
  const isEndDateInFuture =
    generateForm.periodEnd && generateForm.periodEnd > getTodayDate();
  const isStartAfterEnd =
    generateForm.periodStart &&
    generateForm.periodEnd &&
    generateForm.periodStart > generateForm.periodEnd;
  const hasDateError = isEndDateInFuture || isStartAfterEnd;
  const canSubmit = generateForm.customerId && !hasDateError && !isSubmitting;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="xl"
      scrollBehavior="inside"
      closeOnOverlayClick={!isSubmitting}
    >
      <ModalOverlay />
      <ModalContent>
        <ModalHeader
          borderTopRadius={"md"}
          bg={"blue.500"}
          borderBottomWidth="1px"
        >
          <Heading fontWeight={600} size="md" color={"white"}>
            Generate New Invoice
          </Heading>
        </ModalHeader>
        <ModalCloseButton color={"white"} />

        <ModalBody>
          <VStack spacing={6} align="stretch">
            {/* Customer Selection */}
            <FormControl isRequired>
  <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
    Select Customer
  </FormLabel>
  <SearchSelect
    name="customerSearch"
    placeholder="Search customer..."
    size="md"
    data={
      generateForm.customerId
        ? getCustomerLabel(getSelectedAccount(generateForm.customerId))
        : ""
    }
    disabled={isSubmitting}
    options={customerOptions.map((c) => getCustomerLabel(c))}
    onSelect={(e) => {
      const selectedLabel = e.target.value;
      const match = customerOptions.find(
        (c) => getCustomerLabel(c) === selectedLabel,
      );
      handleAccountChange(match ? getAccountSelectionValue(match) : "");
    }}
  />
</FormControl>

            {/* Billing Period */}
            <Box>
              <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}> Billing Period </FormLabel>
              <HStack spacing={4} align="flex-start">
                <FormControl isRequired>
                  <Input
                    type="date"
                    value={generateForm.periodStart}
                    onChange={(e) =>
                      setGenerateForm({
                        ...generateForm,
                        periodStart: e.target.value,
                      })
                    }
                    size="md"
                    isDisabled={isSubmitting}
                  />
                </FormControl>
                <Text pt={2}>to</Text>
                <FormControl isRequired isInvalid={hasDateError}>
                  <Input
                    type="date"
                    value={generateForm.periodEnd}
                    onChange={(e) =>
                      setGenerateForm({
                        ...generateForm,
                        periodEnd: e.target.value,
                      })
                    }
                    size="md"
                    isDisabled={isSubmitting}
                  />
                </FormControl>
              </HStack>
              {(isStartAfterEnd || isEndDateInFuture) && (
                <Box
                  mt={2}
                  px={3}
                  py={2}
                  bg="red.50"
                  borderRadius="md"
                  border="1px solid"
                  borderColor="red.200"
                >
                  {isStartAfterEnd && (
                    <Text fontSize="sm" color="red.600">
                      The end date must be greater than the start date.
                    </Text>
                  )}

                  {isEndDateInFuture && (
                    <Text fontSize="sm" color="red.600">
                      The billing period end date cannot be later than today.
                    </Text>
                  )}
                </Box>
              )}
            </Box>
          </VStack>
        </ModalBody>
        <ModalFooter borderTopWidth="1px">
          <Button
            variant="outline"
            mr={3}
            size={"sm"}
            onClick={onClose}
            isDisabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            colorScheme="blue"
            onClick={onGenerate}
            isLoading={isSubmitting}
            loadingText="Generating..."
            isDisabled={!canSubmit}
            leftIcon={<FiFileText />}
            size="sm"
          >
            Generate Invoice
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};

export default GenerateInvoiceModal;
