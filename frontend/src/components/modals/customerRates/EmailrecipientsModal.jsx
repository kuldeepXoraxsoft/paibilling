import React, { useState, useEffect } from "react";
import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalCloseButton,
  ModalBody,
  ModalFooter,
  FormControl,
  FormLabel,
  Input,
  Textarea,
  Button,
  Text,
  VStack,
  HStack,
  Switch,
  Tag,
  TagLabel,
  TagCloseButton,
  Wrap,
  WrapItem,
  Collapse,
} from "@chakra-ui/react";
import { fetchDefaultBillingExceptions } from "../../../utils/api";
import useNotify from "../../../utils/notify";

const parseEmails = (value) =>
  value
    .split(/[,;]+/)
    .map((v) => v.trim())
    .filter(Boolean);

// "Destination | Increments" per line -> [{ destination, increments }]
const parseExceptionsText = (text) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [destination, increments] = line.split("|").map((p) => p.trim());
      return { destination: destination || "", increments: increments || "" };
    })
    .filter((row) => row.destination);

const exceptionsToText = (list) =>
  (list || []).map((row) => `${row.destination} | ${row.increments}`).join("\n");

const EmailRecipientsModal = ({ isOpen, onClose, onSend, loading }) => {
  const notify = useNotify();
  const [showMessage, setShowMessage] = useState(false);
const [messageText, setMessageText] = useState("");
  const [showRecipients, setShowRecipients] = useState(false);
  const [showCc, setShowCc] = useState(false);
  const [showExceptions, setShowExceptions] = useState(false);

  const [recipientsText, setRecipientsText] = useState("");
  const [ccText, setCcText] = useState("");
  const [exceptionsText, setExceptionsText] = useState("");
  const [loadingDefaults, setLoadingDefaults] = useState(false);

  const recipients = parseEmails(recipientsText);
  const ccList = parseEmails(ccText);

  const removeRecipient = (email) =>
    setRecipientsText(recipients.filter((r) => r !== email).join(", "));

  const removeCc = (email) =>
    setCcText(ccList.filter((c) => c !== email).join(", "));

  // Load the hardcoded default list into the textarea the first time the
  // "billing cycle" section is opened, so the user edits a real starting
  // point instead of a blank box.
  useEffect(() => {
    if (showExceptions && !exceptionsText) {
      (async () => {
        try {
          setLoadingDefaults(true);
          const result = await fetchDefaultBillingExceptions();
          setExceptionsText(exceptionsToText(result?.data));
        } catch (error) {
          notify("error", `Failed to load default billing cycles: ${error.message}`);
        } finally {
          setLoadingDefaults(false);
        }
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showExceptions]);

const handleSend = () => {
  const trimmedMessage = messageText.trim();
  onSend({
    recipients,
    cc: ccList,
    billingExceptions: showExceptions ? parseExceptionsText(exceptionsText) : undefined,
    customMessage: showMessage && trimmedMessage ? trimmedMessage : undefined,
  });
};

  const handleClose = () => {
    if (loading) return;
    setRecipientsText("");
    setMessageText("");
setShowMessage(false);
    setCcText("");
    setExceptionsText("");
    setShowRecipients(false);
    setShowCc(false);
    setShowExceptions(false);
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} isCentered size="lg" scrollBehavior="inside">
      <ModalOverlay />
      <ModalContent borderRadius={"2xl"}>
        <ModalHeader bg={"blue.500"} fontSize={"lg"} color={"white"} borderTopRadius={"xl"}>
          Send Rates
        </ModalHeader>
        <ModalCloseButton isDisabled={loading} color={"white"} />
        <ModalBody maxH="70vh" overflowY="auto">
          <VStack spacing={4} align="stretch">
            <Text fontSize="sm" color="gray.500">
              This always goes to the account's configured rates email address.
              Turn on the switches below if you also want to add recipients, Cc, or change the billing cycle table.
            </Text>

            {/* Additional Recipients toggle */}
            <FormControl>
              <HStack justify="space-between">
                <FormLabel fontSize="sm" fontWeight="600" color="gray.600" mb={0}>
                  Add more recipients (To)
                </FormLabel>
                <Switch
                  colorScheme="blue"
                  isChecked={showRecipients}
                  isDisabled={loading}
                  onChange={(e) => {
                    setShowRecipients(e.target.checked);
                    if (!e.target.checked) setRecipientsText("");
                  }}
                />
              </HStack>
              <Collapse in={showRecipients} animateOpacity>
                <VStack align="stretch" spacing={2} mt={2}>
                  <Input
                    placeholder="extra1@example.com, extra2@example.com"
                    value={recipientsText}
                    onChange={(e) => setRecipientsText(e.target.value)}
                    isDisabled={loading}
                    size="sm"
                  />
                  {recipients.length > 0 && (
                    <Wrap>
                      {recipients.map((email) => (
                        <WrapItem key={email}>
                          <Tag size="sm" borderRadius="full" colorScheme="blue">
                            <TagLabel>{email}</TagLabel>
                            <TagCloseButton
                              isDisabled={loading}
                              onClick={() => removeRecipient(email)}
                            />
                          </Tag>
                        </WrapItem>
                      ))}
                    </Wrap>
                  )}
                </VStack>
              </Collapse>
            </FormControl>

            {/* Cc toggle */}
            <FormControl>
              <HStack justify="space-between">
                <FormLabel fontSize="sm" fontWeight="600" color="gray.600" mb={0}>
                  Add Cc
                </FormLabel>
                <Switch
                  colorScheme="blue"
                  isChecked={showCc}
                  isDisabled={loading}
                  onChange={(e) => {
                    setShowCc(e.target.checked);
                    if (!e.target.checked) setCcText("");
                  }}
                />
              </HStack>
              <Collapse in={showCc} animateOpacity>
                <VStack align="stretch" spacing={2} mt={2}>
                  <Input
                    placeholder="cc1@example.com, cc2@example.com"
                    value={ccText}
                    onChange={(e) => setCcText(e.target.value)}
                    isDisabled={loading}
                    size="sm"
                  />
                  {ccList.length > 0 && (
                    <Wrap>
                      {ccList.map((email) => (
                        <WrapItem key={email}>
                          <Tag size="sm" borderRadius="full" colorScheme="purple">
                            <TagLabel>{email}</TagLabel>
                            <TagCloseButton
                              isDisabled={loading}
                              onClick={() => removeCc(email)}
                            />
                          </Tag>
                        </WrapItem>
                      ))}
                    </Wrap>
                  )}
                </VStack>
              </Collapse>
            </FormControl>

            {/* Custom message toggle */}
<FormControl>
  <HStack justify="space-between">
    <FormLabel fontSize="sm" fontWeight="600" color="gray.600" mb={0}>
      Add custom message
    </FormLabel>
    <Switch
      colorScheme="blue"
      isChecked={showMessage}
      isDisabled={loading}
      onChange={(e) => {
        setShowMessage(e.target.checked);
        if (!e.target.checked) setMessageText("");
      }}
    />
  </HStack>
  <Collapse in={showMessage} animateOpacity>
    <VStack align="stretch" spacing={1} mt={2}>
      <Textarea
        size="sm"
        rows={6}
        maxLength={5000}
        isDisabled={loading}
        placeholder={"Dear Partner,\n\nPlease find our updated rates below..."}
        value={messageText}
        onChange={(e) => setMessageText(e.target.value)}
      />
      <Text fontSize="xs" color="gray.500" textAlign="right">
        {messageText.length}/5000
      </Text>
    </VStack>
  </Collapse>
</FormControl>

            {/* Billing Cycle Exceptions toggle — editable table before send */}
            <FormControl>
              <HStack justify="space-between">
                <FormLabel fontSize="sm" fontWeight="600" color="gray.600" mb={0}>
                  Edit billing cycle table
                </FormLabel>
                <Switch
                  colorScheme="blue"
                  isChecked={showExceptions}
                  isDisabled={loading}
                  onChange={(e) => setShowExceptions(e.target.checked)}
                />
              </HStack>
              <Collapse in={showExceptions} animateOpacity>
                <VStack align="stretch" spacing={2} mt={2}>
                  <Text fontSize="xs" color="gray.500">
                    One destination per line — format: <code>Destination | Increments</code>
                    (e.g. <code>China All | 60/1</code>). Leave as-is to use the default list.
                  </Text>
                  <Textarea
                    size="sm"
                    fontFamily="mono"
                    fontSize="xs"
                    rows={12}
                    isDisabled={loading || loadingDefaults}
                    placeholder={loadingDefaults ? "Loading default list..." : ""}
                    value={exceptionsText}
                    onChange={(e) => setExceptionsText(e.target.value)}
                  />
                </VStack>
              </Collapse>
            </FormControl>
          </VStack>
        </ModalBody>
        <ModalFooter>
          <Button size={"sm"} variant="ghost" mr={3} onClick={handleClose} isDisabled={loading}>
            Cancel
          </Button>
          <Button
            size={"sm"}
            colorScheme="blue"
            onClick={handleSend}
            isLoading={loading}
            loadingText="Sending..."
          >
            Send Email
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};

export default EmailRecipientsModal;