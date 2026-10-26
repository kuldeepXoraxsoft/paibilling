import React, { useEffect, useState } from "react";
import {
  Box,
  Button,
  Card,
  CardBody,
  FormControl,
  FormLabel,
  Grid,
  HStack,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Text,
} from "@chakra-ui/react";
import useNotify from "../../../utils/notify";
import {
  MemoizedInput as Input,
  MemoizedSelect as Select,
} from "../../../components/memoizedinput/memoizedinput";
import {
  updateBillingClassProfile,
  deleteBillingClassProfile,
  uploadBillingClassLogo,
  deleteBillingClassLogo,
} from "../../../utils/api";
import ConfirmDialog from "../../../components/modals/ConfirmDialog";
import LogoUploader from "../../../components/ui/Logouploader";
import { CARD_PROPS, FORM_LABEL_PROPS, INPUT_PROPS } from "../Constants";
import { normalizeBillingProfile } from "../Helpers";

const EMPTY_LOGO_DRAFT = { file: null, removed: false, preview: "" };

const BillingProfileCard = ({ profile, onSaved, profiles = [] }) => {
  const notify = useNotify();
  const [isEditing, setIsEditing] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isReassignDialogOpen, setIsReassignDialogOpen] = useState(false);
  const [reassignTo, setReassignTo] = useState("");
  const [reassignAccountCount, setReassignAccountCount] = useState(0);
  const [local, setLocal] = useState(() => normalizeBillingProfile(profile));
  const [logoDraft, setLogoDraft] = useState(EMPTY_LOGO_DRAFT);
  const logoValue = logoDraft.file ? logoDraft.preview : logoDraft.removed ? "" : local.logoUrl;

  useEffect(() => {
    if (isEditing) return;
    setLocal(normalizeBillingProfile(profile));
  }, [profile, isEditing]);

  const handleDone = async () => {
    const payload = {
      ...local,
      addressLines: Array.isArray(local.addressLines)
        ? local.addressLines
        : String(local.addressLines || "")
            .split("\n")
            .map((l) => l.trim())
            .filter(Boolean),
    };
    // Do not send footerText from the UI; footer is hardcoded server-side
    if (payload.footerText !== undefined) delete payload.footerText;
    // logoUrl is read-only; the logo itself goes through the upload endpoint below
    delete payload.logoUrl;
    try {
      await updateBillingClassProfile(local.tag, payload);
      if (logoDraft.file) await uploadBillingClassLogo(local.tag, logoDraft.file);
      else if (logoDraft.removed) await deleteBillingClassLogo(local.tag);
      setLogoDraft(EMPTY_LOGO_DRAFT);
      notify({ title: "Billing settings saved", status: "success" });
      setIsEditing(false);
      if (typeof onSaved === "function") onSaved();
    } catch (err) {
      notify({ title: "Failed to save", description: err.message, status: "error" });
    }
  };

  const handleCancel = () => {
    setLocal(normalizeBillingProfile(profile));
    setLogoDraft(EMPTY_LOGO_DRAFT);
    setIsEditing(false);
  };

  const handleDelete = () => {
    if (isEditing) return;
    setIsDeleteDialogOpen(true);
  };

  const handleDeleteConfirmed = async () => {
    setIsDeleting(true);
    try {
      await deleteBillingClassProfile(local.tag);
      notify({
        title: "Billing class deleted",
        status: "success",
      });
      setIsDeleteDialogOpen(false);
      if (typeof onSaved === "function") onSaved();
      return;
    } catch (error) {
      if (error?.status === 409) {
        const accountCount = Number(error?.payload?.accountCount || 0);
        setReassignAccountCount(accountCount);
        setIsDeleteDialogOpen(false);
        setReassignTo("");
        setIsReassignDialogOpen(true);
        return;
      }

      notify({
        title: "Failed to delete billing class",
        description: error.message,
        status: "error",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const availableReassignOptions = profiles
    .map((item) => item.tag)
    .filter((tag) => tag && tag !== local.tag)
    .sort((a, b) => a.localeCompare(b));

  const handleReassignDeleteConfirmed = async () => {
    const targetTag = String(reassignTo || "").trim().toLowerCase();
    if (!targetTag || targetTag === local.tag) {
      notify({
        title: "Select a replacement billing class",
        status: "warning",
      });
      return;
    }

    setIsDeleting(true);
    try {
      await deleteBillingClassProfile(local.tag, targetTag);
      notify({
        title: "Billing class deleted",
        description:
          reassignAccountCount > 0
            ? `Accounts were reassigned to ${targetTag}.`
            : undefined,
        status: "success",
      });
      setIsReassignDialogOpen(false);
      if (typeof onSaved === "function") onSaved();
    } catch (error) {
      notify({
        title: "Failed to delete billing class",
        description: error.message,
        status: "error",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Card {...CARD_PROPS}>
      <CardBody px={5} py={5}>
        <HStack justify="space-between" align="start" mb={3}>
          <Box>
            <Text fontSize="15px" fontWeight="600" color="gray.800">
              {local.displayName || local.tag}
            </Text>
            <Text fontSize="12px" color="gray.500" mt={1}>
              Tag: {local.tag}
            </Text>
          </Box>
          <HStack spacing={2}>
            <Button
              size="sm"
              height="34px"
              px={3}
              fontSize="12px"
              fontWeight="500"
              borderRadius="8px"
              borderWidth="0.5px"
              boxShadow="none"
              bg={isEditing ? "green.50" : "gray.50"}
              color={isEditing ? "green.600" : "gray.500"}
              borderColor={isEditing ? "green.200" : "gray.200"}
              _hover={{ bg: isEditing ? "green.100" : "gray.100" }}
              onClick={() => {
                if (isEditing) return handleDone();
                setIsEditing(true);
              }}
            >
              {isEditing ? "Done" : "Edit"}
            </Button>
            {!isEditing && (
              <Button
                size="sm"
                height="34px"
                px={3}
                fontSize="12px"
                fontWeight="500"
                borderRadius="8px"
                borderWidth="0.5px"
                boxShadow="none"
                bg="red.50"
                color="red.600"
                borderColor="red.100"
                _hover={{ bg: "red.100" }}
                onClick={handleDelete}
              >
                Delete
              </Button>
            )}
            {isEditing && (
              <Button
                size="sm"
                height="34px"
                px={3}
                fontSize="12px"
                fontWeight="500"
                borderRadius="8px"
                borderWidth="0.5px"
                boxShadow="none"
                bg="red.50"
                color="red.500"
                borderColor="red.100"
                _hover={{ bg: "red.100" }}
                onClick={handleCancel}
              >
                Cancel
              </Button>
            )}
          </HStack>
        </HStack>

        <Grid templateColumns={{ base: "1fr", md: "1fr 1fr 1fr 1fr" }} gap={3}>
          <FormControl>
            <FormLabel {...FORM_LABEL_PROPS}>Billing Class Name</FormLabel>
            <Input
              {...INPUT_PROPS}
              value={local.displayName || ""}
              onChange={(e) => setLocal((p) => ({ ...p, displayName: e.target.value }))}
              isDisabled={!isEditing}
            />
          </FormControl>
          <FormControl>
            <FormLabel {...FORM_LABEL_PROPS}>Company Name</FormLabel>
            <Input
              {...INPUT_PROPS}
              value={local.companyName || ""}
              onChange={(e) => setLocal((p) => ({ ...p, companyName: e.target.value }))}
              isDisabled={!isEditing}
            />
          </FormControl>
          <FormControl>
            <FormLabel {...FORM_LABEL_PROPS}>Email</FormLabel>
            <Input
              {...INPUT_PROPS}
              value={local.email || ""}
              onChange={(e) => setLocal((p) => ({ ...p, email: e.target.value }))}
              isDisabled={!isEditing}
            />
          </FormControl>
          <FormControl>
            <FormLabel {...FORM_LABEL_PROPS}>Phone</FormLabel>
            <Input
              {...INPUT_PROPS}
              value={local.phone || ""}
              onChange={(e) => setLocal((p) => ({ ...p, phone: e.target.value }))}
              isDisabled={!isEditing}
            />
          </FormControl>

          <FormControl gridColumn={{ base: "span 1", md: "span 2" }}>
            <FormLabel {...FORM_LABEL_PROPS}>Company Address</FormLabel>
            <Input
              as="textarea"
              {...INPUT_PROPS}
              minH="72px"
              value={
                Array.isArray(local.addressLines)
                  ? local.addressLines.join("\n")
                  : String(local.addressLines || "")
              }
              onChange={(e) =>
                setLocal((p) => ({ ...p, addressLines: e.target.value }))
              }
              isDisabled={!isEditing}
            />
          </FormControl>

          <FormControl gridColumn={{ base: "span 1", md: "span 2" }}>
            <FormLabel {...FORM_LABEL_PROPS}>Logo</FormLabel>
            <LogoUploader
              value={logoValue}
              isDisabled={!isEditing}
              onChange={(preview, file) =>
                setLogoDraft({ file: file || null, removed: !preview && !file, preview: preview || "" })
              }
            />
          </FormControl>

          {/* footerText removed: footer will be hardcoded server-side and use billing email from system settings */}

          <FormControl>
            <FormLabel {...FORM_LABEL_PROPS}>Bank Name</FormLabel>
            <Input
              {...INPUT_PROPS}
              value={local.paymentInfo?.bankName || ""}
              onChange={(e) =>
                setLocal((p) => ({ ...p, paymentInfo: { ...p.paymentInfo, bankName: e.target.value } }))
              }
              isDisabled={!isEditing}
            />
          </FormControl>
          <FormControl>
            <FormLabel {...FORM_LABEL_PROPS}>Beneficiary Name</FormLabel>
            <Input
              {...INPUT_PROPS}
              value={local.paymentInfo?.beneficiaryName || ""}
              onChange={(e) =>
                setLocal((p) => ({ ...p, paymentInfo: { ...p.paymentInfo, beneficiaryName: e.target.value } }))
              }
              isDisabled={!isEditing}
            />
          </FormControl>

          <FormControl>
            <FormLabel {...FORM_LABEL_PROPS}>Account No</FormLabel>
            <Input
              {...INPUT_PROPS}
              value={local.paymentInfo?.accountNo || ""}
              onChange={(e) =>
                setLocal((p) => ({ ...p, paymentInfo: { ...p.paymentInfo, accountNo: e.target.value } }))
              }
              isDisabled={!isEditing}
            />
          </FormControl>
          <FormControl>
            <FormLabel {...FORM_LABEL_PROPS}>SWIFT Code</FormLabel>
            <Input
              {...INPUT_PROPS}
              value={local.paymentInfo?.swiftCode || ""}
              onChange={(e) =>
                setLocal((p) => ({ ...p, paymentInfo: { ...p.paymentInfo, swiftCode: e.target.value } }))
              }
              isDisabled={!isEditing}
            />
          </FormControl>
          <FormControl>
            <FormLabel {...FORM_LABEL_PROPS}>IBAN</FormLabel>
            <Input
              {...INPUT_PROPS}
              value={local.paymentInfo?.iban || ""}
              onChange={(e) =>
                setLocal((p) => ({ ...p, paymentInfo: { ...p.paymentInfo, iban: e.target.value } }))
              }
              isDisabled={!isEditing}
            />
          </FormControl>

          <FormControl>
            <FormLabel {...FORM_LABEL_PROPS}>Account Currency</FormLabel>
            <Input
              {...INPUT_PROPS}
              value={local.paymentInfo?.accountCurrency || ""}
              onChange={(e) =>
                setLocal((p) => ({ ...p, paymentInfo: { ...p.paymentInfo, accountCurrency: e.target.value } }))
              }
              isDisabled={!isEditing}
            />
          </FormControl>
          <FormControl>
            <FormLabel {...FORM_LABEL_PROPS}>Bank Address</FormLabel>
            <Input
              as="textarea"
              {...INPUT_PROPS}
              minH="72px"
              value={local.paymentInfo?.bankAddress || ""}
              onChange={(e) =>
                setLocal((p) => ({ ...p, paymentInfo: { ...p.paymentInfo, bankAddress: e.target.value } }))
              }
              isDisabled={!isEditing}
            />
          </FormControl>
        </Grid>

        <ConfirmDialog
          isOpen={isDeleteDialogOpen}
          onClose={() => setIsDeleteDialogOpen(false)}
          onConfirm={handleDeleteConfirmed}
          title="Delete billing class"
          message={`Delete billing class ${local.tag}?`}
          confirmText="Delete"
          cancelText="Cancel"
          type="danger"
          isLoading={isDeleting}
          warningNote="This will remove the billing class profile. If accounts still use it, you will be prompted to reassign them."
        />

        <Modal
          isOpen={isReassignDialogOpen}
          onClose={() => setIsReassignDialogOpen(false)}
          isCentered
          size="sm"
        >
          <ModalOverlay />
          <ModalContent borderRadius="xl">
            <ModalHeader fontSize="md" fontWeight="semibold">
              Reassign Billing Class
            </ModalHeader>
            <ModalCloseButton />
            <ModalBody pb={4}>
              <Text fontSize="sm" color="gray.600" mb={3}>
                Billing class {local.tag} is assigned to {reassignAccountCount} account(s). Select a replacement billing class.
              </Text>
              <FormControl>
                <FormLabel fontSize="sm">Replace with</FormLabel>
                <Select
                  value={reassignTo}
                  onChange={(e) => setReassignTo(e.target.value)}
                  placeholder={availableReassignOptions.length > 0 ? "Select billing class" : "No replacement available"}
                  isDisabled={availableReassignOptions.length === 0}
                >
                  {availableReassignOptions.map((tag) => {
                    const option = profiles.find((item) => item.tag === tag);
                    return (
                      <option key={tag} value={tag}>
                        {option?.displayName || tag}
                      </option>
                    );
                  })}
                </Select>
              </FormControl>
              {availableReassignOptions.length === 0 && (
                <Text mt={3} fontSize="sm" color="orange.500">
                  Create another billing class first, then re-run delete.
                </Text>
              )}
            </ModalBody>
            <ModalFooter>
              <Button size={"sm"} variant="ghost" mr={3} onClick={() => setIsReassignDialogOpen(false)}>
                Cancel
              </Button>
              <Button
                size={"sm"}
                colorScheme="red"
                onClick={handleReassignDeleteConfirmed}
                isLoading={isDeleting}
                isDisabled={!reassignTo || availableReassignOptions.length === 0}
              >
                Reassign & Delete
              </Button>
            </ModalFooter>
          </ModalContent>
        </Modal>
      </CardBody>
    </Card>
  );
};

export default BillingProfileCard;