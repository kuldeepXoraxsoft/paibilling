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
} from "@chakra-ui/react";

const parseEmails = (value) =>
  value
    .split(/[,;]+/)
    .map((v) => v.trim())
    .filter(Boolean);

const EmailRecipientsModal = ({ isOpen, onClose, onSend, loading }) => {
  const [recipientsText, setRecipientsText] = useState("");
  const [ccText, setCcText] = useState("");

  const handleSend = () => {
    onSend({
      recipients: parseEmails(recipientsText),
      cc: parseEmails(ccText),
    });
  };

  const handleClose = () => {
    if (loading) return;
    setRecipientsText("");
    setCcText("");
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} isCentered>
      <ModalOverlay />
      <ModalContent borderRadius={"2xl"}>
        <ModalHeader bg={"blue.500"} fontSize={"lg"} color={"white"} borderTopRadius={"xl"}>Send Rates</ModalHeader>
        <ModalCloseButton isDisabled={loading} color={"white"} />
        <ModalBody>
          <VStack spacing={4} align="stretch">
            <Text fontSize="sm" color="gray.500">
              This always goes to the account's configured rates email address.
              Add extra recipients or Cc below if needed — leave blank to send
              only to the account.
            </Text>
            <FormControl>
              <FormLabel fontSize="sm" fontWeight="600" color="gray.600">
                Additional Recipients (To)
              </FormLabel>
              <Input
                placeholder="extra1@example.com, extra2@example.com"
                value={recipientsText}
                onChange={(e) => setRecipientsText(e.target.value)}
                isDisabled={loading}
              />
            </FormControl>
            <FormControl>
              <FormLabel fontSize="sm" fontWeight="600" color="gray.600">
                Cc
              </FormLabel>
              <Input
                placeholder="cc1@example.com, cc2@example.com"
                value={ccText}
                onChange={(e) => setCcText(e.target.value)}
                isDisabled={loading}
              />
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