import React, { useState, useEffect, useCallback, useId } from "react";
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
  HStack,
  Text,
  Box,
  Tag,
  TagLabel,
  TagCloseButton,
  InputGroup,
  InputRightElement,
  IconButton,
  Divider,
  Switch,
  FormControl,
  FormLabel,
  FormHelperText,
  Badge,
  Tooltip,
  Alert,
  AlertIcon,
  useColorModeValue,
  Collapse,
  Wrap,
  WrapItem,
} from "@chakra-ui/react";
import { FiPlus, FiMail, FiInfo, FiUser, FiRotateCcw } from "react-icons/fi";
import { MemoizedInput } from "../../memoizedinput/memoizedinput";

// ─── Helpers ──────────────────────────────────────────────────────────────────

const isValidEmail = (email) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());

const parseEmailField = (value) => {
  if (!value) return [];
  if (Array.isArray(value)) return value.flatMap((v) => parseEmailField(v));

  const str = String(value).trim();
  if (!str) return [];

  if (str.startsWith("[") && str.endsWith("]")) {
    try {
      const parsed = JSON.parse(str);
      if (Array.isArray(parsed)) return parsed.flatMap((v) => parseEmailField(v));
    } catch (_) {}
  }

  return str.split(/[,;]+/).map((e) => e.trim()).filter(Boolean);
};

const resolveBillingEmails = (account) => {
  const candidates = [
    ...parseEmailField(account?.billingEmails),
    ...parseEmailField(account?.billingEmail),
  ];
  const seen = new Set();
  return candidates.filter((email) => {
    const key = email.toLowerCase();
    if (!isValidEmail(email) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

const resolveAccountEmail = (account) => {
  const email = String(account?.email || "").trim();
  return isValidEmail(email) ? email : null;
};

// ─── EmailTag ─────────────────────────────────────────────────────────────────

const EmailTag = React.memo(({ email, onRemove, colorScheme = "blue" }) => (
  <Tag
    size="md"
    borderRadius="full"
    variant="subtle"
    colorScheme={colorScheme}
    maxW="260px"
  >
    <TagLabel fontSize="12px" isTruncated title={email}>
      {email}
    </TagLabel>
    <TagCloseButton onClick={() => onRemove(email)} />
  </Tag>
));
EmailTag.displayName = "EmailTag";

// ─── RemovedEmailChip — clickable chip to re-add a removed email ──────────────

const RemovedEmailChip = React.memo(({ email, onReAdd }) => {
  const chipBg     = useColorModeValue("gray.100", "gray.600");
  const chipColor  = useColorModeValue("gray.500", "gray.300");
  const chipHover  = useColorModeValue("gray.200", "gray.500");

  return (
    <Tag
      size="sm"
      borderRadius="full"
      variant="subtle"
      bg={chipBg}
      color={chipColor}
      cursor="pointer"
      _hover={{ bg: chipHover }}
      onClick={() => onReAdd(email)}
      title={`Click to re-add ${email}`}
      maxW="220px"
    >
      <Box as={FiRotateCcw} boxSize="10px" mr={1} flexShrink={0} />
      <TagLabel fontSize="11px" isTruncated>
        {email}
      </TagLabel>
    </Tag>
  );
});
RemovedEmailChip.displayName = "RemovedEmailChip";

// ─── EmailInput ───────────────────────────────────────────────────────────────
// FIX: accepts `inputName` prop so each instance gets a unique name="" attribute,
// preventing the browser from sharing autocomplete suggestions between the
// To and CC fields.

const EmailInput = React.memo(({ onAdd, placeholder, inputName }) => {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  const commit = useCallback(() => {
    const trimmed = value.trim();
    if (!trimmed) return;
    if (!isValidEmail(trimmed)) {
      setError("Invalid email address");
      return;
    }
    onAdd(trimmed);
    setValue("");
    setError("");
  }, [value, onAdd]);

  const handleKey = useCallback(
    (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        commit();
      }
    },
    [commit],
  );

  return (
    <Box>
      <InputGroup size="sm">
        <MemoizedInput
          // FIX: unique name + autoComplete="off" per field so browsers don't
          // cross-pollinate suggestions between To and CC inputs.
          name={inputName}
          autoComplete="off"
          pr="36px"
          placeholder={placeholder}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError("");
          }}
          onKeyDown={handleKey}
          borderRadius="8px"
          isInvalid={!!error}
        />
        <InputRightElement>
          <IconButton
            icon={<FiPlus />}
            size="xs"
            variant="ghost"
            colorScheme="blue"
            aria-label="Add email"
            onClick={commit}
          />
        </InputRightElement>
      </InputGroup>
      {error && (
        <Text fontSize="11px" color="red.500" mt="2px">
          {error}
        </Text>
      )}
    </Box>
  );
});
EmailInput.displayName = "EmailInput";

// ─── Main Modal ───────────────────────────────────────────────────────────────

const SendInvoiceEmailModal = ({
  isOpen,
  onClose,
  invoice,
  account,
  onSend,
  isSending = false,
}) => {
  const bg        = useColorModeValue("white", "gray.800");
  const sectionBg = useColorModeValue("gray.50", "gray.700");
  const hintColor = useColorModeValue("gray.500", "gray.400");

  // Unique id prefix so input name attrs don't clash if modal is ever
  // rendered multiple times on the same page.
  const uid = useId();

  // ── Derived values ───────────────────────────────────────────────────────
  const billingEmails = resolveBillingEmails(account);
  const accountEmail  = resolveAccountEmail(account);
  const customerEmail = String(invoice?.customerEmail || "").trim();
  const hasValidCustomerEmail =
    customerEmail &&
    isValidEmail(customerEmail) &&
    !billingEmails.map((e) => e.toLowerCase()).includes(customerEmail.toLowerCase());

  // ── State ────────────────────────────────────────────────────────────────
  const [recipients,        setRecipients]        = useState([]);
  const [cc,                setCc]                = useState([]);
  const [ccEnabled,         setCcEnabled]         = useState(false);
  // FIX: track which billing emails were removed so we can offer re-add chips
  const [removedBilling,    setRemovedBilling]    = useState([]); // emails removed from TO
  const [removedCcBilling,  setRemovedCcBilling]  = useState([]); // emails removed from CC

  // Reset on open
  useEffect(() => {
    if (!isOpen) return;
    const initialCc = accountEmail ? [accountEmail] : [];
    setRecipients(billingEmails);
    setCc(initialCc);
    setCcEnabled(initialCc.length > 0);
    setRemovedBilling([]);
    setRemovedCcBilling([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // ── Generic list helpers ─────────────────────────────────────────────────
  const addToList = useCallback(
    (setter) => (email) => {
      setter((prev) => {
        const lower = prev.map((e) => e.toLowerCase());
        return lower.includes(email.toLowerCase()) ? prev : [...prev, email];
      });
    },
    [],
  );

  const removeFromList = useCallback((setter) => (email) => {
    setter((prev) => prev.filter((e) => e !== email));
  }, []);

  // ── TO helpers ───────────────────────────────────────────────────────────
  const addRecipient = addToList(setRecipients);

  const removeRecipient = useCallback(
    (email) => {
      setRecipients((prev) => prev.filter((e) => e !== email));
      // FIX: if the removed email was one of the original billing emails,
      // push it to the removed list so the re-add chip appears.
      if (billingEmails.map((e) => e.toLowerCase()).includes(email.toLowerCase())) {
        setRemovedBilling((prev) => {
          const lower = prev.map((e) => e.toLowerCase());
          return lower.includes(email.toLowerCase()) ? prev : [...prev, email];
        });
      }
    },
    [billingEmails],
  );

  const reAddRecipient = useCallback(
    (email) => {
      addRecipient(email);
      setRemovedBilling((prev) => prev.filter((e) => e !== email));
    },
    [addRecipient],
  );

  // ── CC helpers ───────────────────────────────────────────────────────────
  const addCc = addToList(setCc);

  const removeCc = useCallback(
    (email) => {
      setCc((prev) => prev.filter((e) => e !== email));
      // Track removed CC emails that came from the initial account email
      if (accountEmail && email.toLowerCase() === accountEmail.toLowerCase()) {
        setRemovedCcBilling((prev) => {
          const lower = prev.map((e) => e.toLowerCase());
          return lower.includes(email.toLowerCase()) ? prev : [...prev, email];
        });
      }
    },
    [accountEmail],
  );

  const reAddCc = useCallback(
    (email) => {
      addCc(email);
      setRemovedCcBilling((prev) => prev.filter((e) => e !== email));
    },
    [addCc],
  );

  // ── Customer email quick-add ─────────────────────────────────────────────
  const addCustomerEmailToRecipients = useCallback(() => {
    addRecipient(customerEmail);
  }, [customerEmail, addRecipient]);

  const addCustomerEmailToCc = useCallback(() => {
    setCcEnabled(true);
    addCc(customerEmail);
  }, [customerEmail, addCc]);

  // ── Send ─────────────────────────────────────────────────────────────────
  const handleSend = useCallback(async () => {
    if (recipients.length === 0 || isSending) return;
    await onSend(recipients, ccEnabled ? cc : []);
  }, [recipients, cc, ccEnabled, isSending, onSend]);

  const canSend = recipients.length > 0 && !isSending;

  const customerEmailInTo = recipients.map((e) => e.toLowerCase()).includes(customerEmail.toLowerCase());
  const customerEmailInCc = cc.map((e) => e.toLowerCase()).includes(customerEmail.toLowerCase());

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <Modal isOpen={isOpen} onClose={onClose} size="lg" isCentered>
      <ModalOverlay backdropFilter="blur(2px)" />
      <ModalContent bg={bg} borderRadius="12px">
        <ModalHeader fontSize="16px" fontWeight="600" pb={2}>
          <HStack spacing={2}>
            <FiMail />
            <Text>Send Invoice Email</Text>
          </HStack>
        </ModalHeader>
        <ModalCloseButton />

        <ModalBody py={4}>
          <VStack spacing={5} align="stretch">

            {/* ── Invoice info pill ── */}
            <HStack bg={sectionBg} px={3} py={2} borderRadius="8px" spacing={3} flexWrap="wrap">
              <Text fontSize="13px" >Invoice No.</Text>
              <Badge colorScheme="blue" borderRadius="full" px={2}>
                {invoice?.invoiceNumber}
              </Badge>
              <Text fontSize="13px" color={hintColor}>·</Text>
              <Text fontSize="13px" fontWeight="500" isTruncated>
                {invoice?.customerName}
              </Text>
            </HStack>

            {/* ── Optional customer email quick-add ── */}
            {hasValidCustomerEmail && (
              <Box
                bg={sectionBg}
                borderRadius="8px"
                px={3}
                py={2}
                borderLeft="3px solid"
                borderLeftColor="blue.300"
              >
                <HStack justify="space-between" flexWrap="wrap" gap={2}>
                  <HStack spacing={2} minW={0}>
                    <FiUser size={13} color="var(--chakra-colors-blue-500)" />
                    <Text fontSize="12px" color="blue.600" fontWeight="500" isTruncated title={customerEmail}>
                      {customerEmail}
                    </Text>
                    <Text fontSize="11px" color={hintColor}>(customer email)</Text>
                  </HStack>
                  <HStack spacing={2} flexShrink={0}>
                    <Button
                      size="xs"
                      variant="outline"
                      colorScheme="blue"
                      isDisabled={customerEmailInTo}
                      onClick={addCustomerEmailToRecipients}
                    >
                      {customerEmailInTo ? "Added to To" : "+ Add to To"}
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      colorScheme="gray"
                      isDisabled={customerEmailInCc}
                      onClick={addCustomerEmailToCc}
                    >
                      {customerEmailInCc ? "Added to CC" : "+ Add to CC"}
                    </Button>
                  </HStack>
                </HStack>
              </Box>
            )}

            {/* ── TO recipients ── */}
            <Box>
              <HStack mb={2} justify="space-between">
                <Text fontSize="13px" fontWeight="600" color="gray.600">
                  To <Text as="span" color="red.400">*</Text>
                </Text>
                <Text fontSize="11px" color={hintColor}>
                  {recipients.length} recipient{recipients.length !== 1 ? "s" : ""}
                </Text>
              </HStack>

              {recipients.length > 0 ? (
                <Wrap bg={sectionBg} borderRadius="8px" p={2} mb={2} spacing={2} minH="40px">
                  {recipients.map((email) => (
                    <WrapItem key={email}>
                      <EmailTag email={email} onRemove={removeRecipient} colorScheme="blue" />
                    </WrapItem>
                  ))}
                </Wrap>
              ) : (
                <Alert status="warning" borderRadius="8px" mb={2} py={2} fontSize="13px">
                  <AlertIcon boxSize={4} />
                  No recipients. Add at least one email to send.
                </Alert>
              )}

              {/* FIX: removed billing email re-add chips */}
              {removedBilling.length > 0 && (
                <Box mb={2}>
                  <Text fontSize="11px" color={"gray.600"} mb={1}>
                    Removed — click to re-add :
                  </Text>
                  <Wrap spacing={1}>
                    {removedBilling.map((email) => (
                      <WrapItem key={email}>
                        <RemovedEmailChip email={email} onReAdd={reAddRecipient} />
                      </WrapItem>
                    ))}
                  </Wrap>
                </Box>
              )}

              {billingEmails.length === 0 && recipients.length === 0 && (
                <Text fontSize="11px" color={hintColor} mb={2}>
                  No billing emails found on this account. Add recipients manually below.
                </Text>
              )}

              {/* FIX: unique inputName so browser autocomplete stays isolated */}
              <EmailInput
                inputName={`${uid}-to`}
                onAdd={addRecipient}
                placeholder="Add recipient email and press Enter…"
              />
            </Box>

            <Divider />

            {/* ── CC section ── */}
            <Box>
              <FormControl display="flex" alignItems="center" mb={ccEnabled ? 3 : 0}>
                <FormLabel fontSize="13px" fontWeight="600" color="gray.600" mb={0} mr={3}>
                  CC
                </FormLabel>
                <Switch
                  size="sm"
                  colorScheme="blue"
                  isChecked={ccEnabled}
                  onChange={(e) => setCcEnabled(e.target.checked)}
                />
                {accountEmail && (
                  <Tooltip
                    label={`Account email: ${accountEmail} — pre-filled as CC`}
                    placement="top"
                    fontSize="12px"
                  >
                    <Box ml={2} color={hintColor} cursor="help">
                      <FiInfo size={13} />
                    </Box>
                  </Tooltip>
                )}
              </FormControl>

              <Collapse in={ccEnabled} animateOpacity>
                <VStack align="stretch" spacing={2}>
                  {cc.length > 0 && (
                    <Wrap bg={sectionBg} borderRadius="8px" p={2} spacing={2}>
                      {cc.map((email) => (
                        <WrapItem key={email}>
                          <EmailTag email={email} onRemove={removeCc} colorScheme="gray" />
                        </WrapItem>
                      ))}
                    </Wrap>
                  )}

                  {/* FIX: removed CC email re-add chips */}
                  {removedCcBilling.length > 0 && (
                    <Box>
                      <Text fontSize="11px" color={hintColor} mb={1}>
                        Removed — click to re-add:
                      </Text>
                      <Wrap spacing={1}>
                        {removedCcBilling.map((email) => (
                          <WrapItem key={email}>
                            <RemovedEmailChip email={email} onReAdd={reAddCc} />
                          </WrapItem>
                        ))}
                      </Wrap>
                    </Box>
                  )}

                  {/* FIX: unique inputName for CC field */}
                  <EmailInput
                    inputName={`${uid}-cc`}
                    onAdd={addCc}
                    placeholder="Add CC email and press Enter…"
                  />
                  {accountEmail && (
                    <FormHelperText fontSize="11px" color={hintColor} mt={0}>
                      Account email ({accountEmail}) is pre-filled. Add or remove as needed.
                    </FormHelperText>
                  )}
                </VStack>
              </Collapse>
            </Box>

          </VStack>
        </ModalBody>

        <ModalFooter gap={3} pt={2}>
          <Button size="sm" variant="ghost" onClick={onClose} isDisabled={isSending}>
            Cancel
          </Button>
          <Button
            size="sm"
            colorScheme="blue"
            leftIcon={<FiMail />}
            onClick={handleSend}
            isLoading={isSending}
            isDisabled={!canSend}
            loadingText="Sending…"
          >
            Send to {recipients.length} recipient{recipients.length !== 1 ? "s" : ""}
            {ccEnabled && cc.length > 0 ? ` (+${cc.length} CC)` : ""}
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};

export default SendInvoiceEmailModal;