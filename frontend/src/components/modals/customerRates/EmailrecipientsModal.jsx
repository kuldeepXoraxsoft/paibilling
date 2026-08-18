import React, { useState } from "react";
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

const parseEmails = (value) =>
  value
    .split(/[,;]+/)
    .map((v) => v.trim())
    .filter(Boolean);

const EmailRecipientsModal = ({ isOpen, onClose, onSend, loading }) => {
  const [showRecipients, setShowRecipients] = useState(false);
  const [showCc, setShowCc] = useState(false);

  const [recipientsText, setRecipientsText] = useState("");
  const [ccText, setCcText] = useState("");

  const recipients = parseEmails(recipientsText);
  const ccList = parseEmails(ccText);

  const removeRecipient = (email) =>
    setRecipientsText(recipients.filter((r) => r !== email).join(", "));

  const removeCc = (email) =>
    setCcText(ccList.filter((c) => c !== email).join(", "));

  const handleSend = () => {
    onSend({
      recipients,
      cc: ccList,
    });
  };

  const handleClose = () => {
    if (loading) return;
    setRecipientsText("");
    setCcText("");
    setShowRecipients(false);
    setShowCc(false);
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} isCentered>
      <ModalOverlay />
      <ModalContent borderRadius={"2xl"}>
        <ModalHeader bg={"blue.500"} fontSize={"lg"} color={"white"} borderTopRadius={"xl"}>
          Send Rates
        </ModalHeader>
        <ModalCloseButton isDisabled={loading} color={"white"} />
        <ModalBody>
          <VStack spacing={4} align="stretch">
            <Text fontSize="sm" color="gray.500">
              This always goes to the account's configured rates email address.
              Turn on the switches below if you also want to add recipients or Cc.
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