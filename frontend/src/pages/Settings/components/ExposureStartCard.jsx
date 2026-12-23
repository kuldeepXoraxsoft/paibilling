import React, { useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogBody,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogOverlay,
  Box,
  Button,
  Card,
  CardBody,
  FormControl,
  FormHelperText,
  FormLabel,
  HStack,
  Icon,
  Input,
  Text,
  useDisclosure,
} from "@chakra-ui/react";
import { FiLock } from "react-icons/fi";
import useNotify from "../../../utils/notify";
import { setExposureStartAt } from "../../../utils/api";
import { CARD_PROPS, FORM_LABEL_PROPS, INPUT_PROPS } from "../Constants";
import SectionHeader from "./SectionHeader";

const todayUtc = () => new Date().toISOString().slice(0, 10);

// "YYYY-MM-DD" -> epoch ms at 00:00 UTC
const dateToUtcMs = (value) => {
  const [y, m, d] = value.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};

const formatUtc = (ms) =>
  `${new Date(Number(ms)).toISOString().slice(0, 16).replace("T", " ")} UTC`;

const ExposureStartCard = ({ exposureStartAt, onSaved }) => {
  const notify = useNotify();
  const { isOpen, onOpen, onClose } = useDisclosure();
  const cancelRef = useRef(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  const isLocked =
    exposureStartAt !== null &&
    exposureStartAt !== undefined &&
    exposureStartAt !== "";

  const handleConfirm = async () => {
    setSaving(true);
    try {
      const resp = await setExposureStartAt(dateToUtcMs(draft));
      onSaved(resp.exposureStartAt);
      onClose();
      notify({
        title: "Exposure start date set",
        status: "success",
        isClosable: true,
      });
    } catch (error) {
      notify({
        title: "Could not set start date",
        description: error.message,
        status: "error",
        isClosable: true,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card {...CARD_PROPS}>
      <CardBody px={5} py={5}>
        <SectionHeader>Exposure Tracking</SectionHeader>

        {isLocked ? (
          <FormControl maxW={{ base: "100%", md: "360px" }}>
            <FormLabel {...FORM_LABEL_PROPS}>Exposure start (go-live)</FormLabel>
            <HStack>
              <Icon as={FiLock} boxSize={3.5} color="gray.500" />
              <Text fontSize="13px" fontWeight="500">
                {formatUtc(exposureStartAt)}
              </Text>
            </HStack>
            <FormHelperText fontSize="12px" color="gray.500">
              Locked. CDRs, invoices and payments before this moment are not
              counted in exposure.
            </FormHelperText>
          </FormControl>
        ) : (
          <FormControl maxW={{ base: "100%", md: "360px" }}>
            <FormLabel {...FORM_LABEL_PROPS}>
              Exposure start date (00:00 UTC)
            </FormLabel>
            <HStack align="start">
              <Input
                {...INPUT_PROPS}
                type="date"
                max={todayUtc()}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
              <Button
                size="sm"
                height="34px"
                colorScheme="blue"
                isDisabled={!draft}
                onClick={onOpen}
              >
                Set
              </Button>
            </HStack>
            <FormHelperText fontSize="12px" color="gray.500">
              Not set: CDR aggregation is paused. This can be set only once.
            </FormHelperText>
          </FormControl>
        )}
      </CardBody>

      <AlertDialog
        isOpen={isOpen}
        leastDestructiveRef={cancelRef}
        onClose={onClose}
        isCentered
      >
        <AlertDialogOverlay>
          <AlertDialogContent>
            <AlertDialogHeader fontSize="md">
              Set exposure start date?
            </AlertDialogHeader>
            <AlertDialogBody>
              <Box fontSize="13px">
                <Text mb={2}>
                  Start: <b>{draft && formatUtc(dateToUtcMs(draft))}</b>. This
                  cannot be changed from the UI afterwards.
                </Text>
                <Text>
                  Make sure the opening balances (Upload Exposure) for this date
                  are already uploaded. CDR aggregation starts right after you
                  confirm.
                </Text>
              </Box>
            </AlertDialogBody>
            <AlertDialogFooter>
              <Button
                ref={cancelRef}
                size="sm"
                onClick={onClose}
                isDisabled={saving}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                colorScheme="blue"
                ml={3}
                onClick={handleConfirm}
                isLoading={saving}
              >
                Confirm
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialogOverlay>
      </AlertDialog>
    </Card>
  );
};

export default ExposureStartCard;