import React from "react";
import {
  Box,
  Button,
  Flex,
  HStack,
  Icon,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Text,
} from "@chakra-ui/react";

/**
 * The standard modal: same header, padding, footer buttons and "busy" behaviour everywhere.
 *
 *   <AppModal isOpen={isOpen} onClose={onClose} title="Record Payment" subtitle="Inbound / outbound"
 *             icon={FiDollarSign} size="xl"
 *             onSubmit={handleSave} submitLabel="Save" isSubmitting={saving} isSubmitDisabled={!valid}>
 *     ...form fields...
 *   </AppModal>
 *
 * Custom footer: pass `footer={<>...</>}`; view-only modal: `hideFooter`.
 * While `isSubmitting` the modal cannot be closed by overlay / Esc / X.
 */
const AppModal = ({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  size = "lg",
  isCentered = true,
  scrollBehavior = "inside",
  children,
  footer,
  hideFooter = false,
  onSubmit,
  submitLabel = "Save",
  cancelLabel = "Cancel",
  submitColorScheme = "blue",
  isSubmitting = false,
  isSubmitDisabled = false,
  closeOnOverlayClick = false,
  bodyProps,
  ...rest
}) => {
  const busy = isSubmitting;
  const handleClose = () => {
    if (!busy) onClose?.();
  };
  const showFooter = !hideFooter && (footer || onSubmit);

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      size={size}
      isCentered={isCentered}
      scrollBehavior={scrollBehavior}
      closeOnOverlayClick={closeOnOverlayClick && !busy}
      closeOnEsc={!busy}
      {...rest}
    >
      <ModalOverlay bg="blackAlpha.500" />
      <ModalContent mx={{ base: 3, md: 0 }}>
        <ModalHeader px={5} py={3} bg="gray.50" borderBottom="1px solid" borderColor="gray.200">
          <HStack spacing={3}>
            {icon && (
              <Flex w="32px" h="32px" borderRadius="lg" bg="blue.50" color="blue.500" align="center" justify="center" flexShrink={0}>
                <Icon as={icon} boxSize={4} />
              </Flex>
            )}
            <Box minW={0}>
              <Text textStyle="sectionTitle" noOfLines={1}>{title}</Text>
              {subtitle && <Text textStyle="caption" fontWeight={400} noOfLines={2}>{subtitle}</Text>}
            </Box>
          </HStack>
        </ModalHeader>
        <ModalCloseButton isDisabled={busy} top={3} />

        <ModalBody px={5} py={4} {...bodyProps}>
          {children}
        </ModalBody>

        {showFooter && (
          <ModalFooter px={5} py={3} gap={2} borderTop="1px solid" borderColor="gray.200">
            {footer || (
              <>
                <Button variant="ghost" onClick={handleClose} isDisabled={busy}>
                  {cancelLabel}
                </Button>
                <Button colorScheme={submitColorScheme} onClick={onSubmit} isLoading={isSubmitting} isDisabled={isSubmitDisabled}>
                  {submitLabel}
                </Button>
              </>
            )}
          </ModalFooter>
        )}
      </ModalContent>
    </Modal>
  );
};

export default AppModal;
