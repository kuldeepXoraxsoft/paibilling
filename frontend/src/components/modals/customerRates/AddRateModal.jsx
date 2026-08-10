import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Modal, ModalOverlay, ModalContent, ModalHeader, ModalCloseButton,
  ModalBody, ModalFooter, Button, FormControl, FormLabel, Input,
  VStack, HStack, Text, Alert, AlertIcon, AlertDescription, NumberInput, NumberInputField, NumberInputStepper,
 NumberIncrementStepper, NumberDecrementStepper,
} from "@chakra-ui/react";
import { MemoizedSearchSelect } from "../../memoizedinput/memoizedinput";
import { fetchCountryCodes } from "../../../utils/api";

const SEARCH_DEBOUNCE_MS = 500;

const AddRateModal = ({ isOpen, onClose, submitting, accountLabel, trunkLabel, onSubmit }) => {
  const emptyForm = {
    areaPrefix: "",
    areaName: "",
    destination: "",
    rate: "",
    initialIncrement: 60,
    subsequentIncrement: 60,
    effectiveDate: "",
  };

  const [form, setForm] = useState(emptyForm);
  const [countrySearch, setCountrySearch] = useState("");
  const [countryResults, setCountryResults] = useState([]);
  const [countryLoading, setCountryLoading] = useState(false);
  const [error, setError] = useState("");
  const debounceRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      setForm(emptyForm);
      setCountrySearch("");
      setCountryResults([]);
      setError("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // ── Debounced server-side country search ──────────────────────────────
  useEffect(() => {
    if (!isOpen) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);

    const q = countrySearch.trim();
    if (!q) {
      setCountryResults([]);
      return;
    }

    debounceRef.current = setTimeout(async () => {
      try {
        setCountryLoading(true);
        const data = await fetchCountryCodes({ search: q, limit: 20 });
        setCountryResults(Array.isArray(data?.countryCodes) ? data.countryCodes : []);
      } catch (err) {
        setCountryResults([]);
      } finally {
        setCountryLoading(false);
      }
    }, SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(debounceRef.current);
  }, [countrySearch, isOpen]);

  const countryOptions = useMemo(
    () => countryResults.map((c) => `${c.country_name} (${c.code})`),
    [countryResults],
  );

  const handleCountrySelect = (e) => {
    const label = e.target.value;
    const match = countryResults.find((c) => `${c.country_name} (${c.code})` === label);
    if (match) {
      setCountrySearch(label);
      setForm((prev) => ({
        ...prev,
        areaPrefix: match.code,
        destination: match.country_name,
        areaName: prev.areaName || match.country_name,
        initialIncrement: match.initialIncrement ?? prev.initialIncrement,
        subsequentIncrement: match.subsequentIncrement ?? prev.subsequentIncrement,
      }));
    }
  };

  const setField = (name, value) => setForm((prev) => ({ ...prev, [name]: value }));

  const canSubmit =
    form.areaPrefix.trim() &&
    form.rate !== "" &&
    !Number.isNaN(Number(form.rate)) &&
    form.effectiveDate &&
    !submitting;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setError("");
    try {
      await onSubmit({
        areaPrefix: form.areaPrefix.trim(),
        areaName: form.areaName.trim() || form.destination.trim(),
        destination: form.destination.trim(),
        rate: Number(form.rate),
        initialIncrement: Number(form.initialIncrement),
        subsequentIncrement: Number(form.subsequentIncrement),
        effectiveDate: form.effectiveDate,
      });
      setForm(emptyForm);
    } catch (err) {
      if (!err.conflict) setError(err.message || "Failed to create rate");
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={submitting ? () => {} : onClose} isCentered size="lg" closeOnOverlayClick={!submitting}>
      <ModalOverlay />
      <ModalContent borderRadius="lg">
        <ModalHeader bg="blue.500" color="white" borderTopRadius="lg">Add New Rate</ModalHeader>
        <ModalCloseButton isDisabled={submitting} color="white" />
        <ModalBody>
          <VStack align="stretch" spacing={4}>
            {(accountLabel || trunkLabel) && (
              <HStack fontSize="sm" color="gray.600" spacing={4}>
                {accountLabel && <Text><b>Account:</b> {accountLabel}</Text>}
                {trunkLabel && <Text><b>Trunk:</b> {trunkLabel}</Text>}
              </HStack>
            )}

            <FormControl isRequired>
              <FormLabel fontSize="12px" fontWeight="600" color="gray.500">
                Country / Destination {countryLoading && "· searching…"}
              </FormLabel>
              <MemoizedSearchSelect
                name="countrySearch"
                placeholder="Type to search country..."
                bg="gray.100"
                data={countrySearch}
                options={countryOptions}
                onChange={(e) => setCountrySearch(e.target.value)}
                onSelect={handleCountrySelect}
              />
            </FormControl>

            <HStack spacing={3}>
              <FormControl isRequired>
                <FormLabel fontSize="12px" fontWeight="600" color="gray.500">Area Prefix</FormLabel>
                <Input size="sm" value={form.areaPrefix} onChange={(e) => setField("areaPrefix", e.target.value)} />
              </FormControl>
              <FormControl>
                <FormLabel fontSize="12px" fontWeight="600" color="gray.500">Area Name</FormLabel>
                <Input size="sm" value={form.areaName} onChange={(e) => setField("areaName", e.target.value)} />
              </FormControl>
            </HStack>

            <HStack spacing={3}>
              <FormControl isRequired>
                <FormLabel fontSize="12px" fontWeight="600" color="gray.500">Rate</FormLabel>
                <Input size="sm" type="number" step="0.0001" value={form.rate} onChange={(e) => setField("rate", e.target.value)} />
              </FormControl>
              <FormControl isRequired>
                <FormLabel fontSize="12px" fontWeight="600" color="gray.500">Effective Date</FormLabel>
                <Input size="sm" type="date" value={form.effectiveDate} onChange={(e) => setField("effectiveDate", e.target.value)} />
              </FormControl>
            </HStack>

            <HStack spacing={3}>
              <FormControl>
                <FormLabel fontSize="12px" fontWeight="600" color="gray.500">Initial Increment</FormLabel>
                <Input size="sm" type="number" value={form.initialIncrement} onChange={(e) => setField("initialIncrement", e.target.value)} />
              </FormControl>
              <FormControl>
                <FormLabel fontSize="12px" fontWeight="600" color="gray.500">Subsequent Increment</FormLabel>
                <Input size="sm" type="number" value={form.subsequentIncrement} onChange={(e) => setField("subsequentIncrement", e.target.value)} />
              </FormControl>
            </HStack>

            {error && (
              <Alert status="error" borderRadius="md" py={2}>
                <AlertIcon />
                <AlertDescription fontSize="sm">{error}</AlertDescription>
              </Alert>
            )}
          </VStack>
        </ModalBody>
        <ModalFooter>
          <Button size="sm" variant="ghost" mr={3} onClick={onClose} isDisabled={submitting}>Cancel</Button>
          <Button size="sm" colorScheme="blue" onClick={handleSubmit} isDisabled={!canSubmit} isLoading={submitting} loadingText="Adding...">
            Add Rate
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};

export default AddRateModal;