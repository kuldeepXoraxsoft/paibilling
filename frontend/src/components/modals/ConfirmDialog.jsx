import React from 'react';
import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalBody,
  ModalFooter,
  ModalCloseButton,
  Button,
  Text,
  VStack,
  HStack,
  Icon,
  FormControl,
  FormLabel,
  RadioGroup,
  Radio,
  Input,
  Select,
  Box,
} from '@chakra-ui/react';
import { FiAlertTriangle, FiAlertCircle, FiInfo } from 'react-icons/fi';

const TYPE_CONFIG = {
  danger: {
    colorScheme: 'red',
    iconColor: 'red.500',
    icon: FiAlertTriangle,
    headerBorder: 'red.100',
  },
  warning: {
    colorScheme: 'orange',
    iconColor: 'orange.500',
    icon: FiAlertCircle,
    headerBorder: 'orange.100',
  },
  info: {
    colorScheme: 'blue',
    iconColor: 'blue.500',
    icon: FiInfo,
    headerBorder: 'blue.100',
  },
};

function buildInitialValues(fields) {
  const values = {};
  (fields || []).forEach((f) => {
    values[f.name] = f.default ?? '';
  });
  return values;
}

function DynamicField({ field, value, onChange }) {
  switch (field.type) {
    case 'radio':
        return (
          <RadioGroup value={value} onChange={onChange}>
            <HStack spacing={4}>
              {(field.options || []).map((opt) => (
                <Radio key={opt.value} value={opt.value}>
                  {opt.label}
                </Radio>
              ))}
            </HStack>
          </RadioGroup>
        );
    case 'select':
      return (
        <Select size="sm" value={value} onChange={(e) => onChange(e.target.value)}>
          {(field.options || []).map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </Select>
      );
    case 'date':
      return (
        <Input
          type="date"
          size="sm"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case 'text':
    default:
      return (
        <Input
          size="sm"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }
}

const ConfirmDialog = ({
  isOpen,
  onClose,
  onConfirm,
  title = 'Confirm Action',
  message = 'Are you sure you want to proceed?',
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  type = 'danger',
  isLoading = false,
  showWarningNote = true,        // only shown for danger/warning by default
  warningNote = 'This action cannot be undone.',
  fields = null,                 // optional dynamic extra-fields config (see above)
}) => {
  const cancelRef = React.useRef();
  const bodyId = React.useId();
  const config = TYPE_CONFIG[type] ?? TYPE_CONFIG.info;

  const [fieldValues, setFieldValues] = React.useState(() => buildInitialValues(fields));

  // Reset to defaults each time the dialog opens, so a previous run's
  // choices don't leak into the next confirmation.
  React.useEffect(() => {
    if (isOpen) setFieldValues(buildInitialValues(fields));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const visibleFields = (fields || []).filter(
    (f) => !f.showWhen || f.showWhen(fieldValues),
  );

  const isBlockedByRequiredField = visibleFields.some(
    (f) => f.required && !String(fieldValues[f.name] ?? '').trim(),
  );

  const handleConfirmClick = () => {
    if (isLoading || isBlockedByRequiredField) return;
    if (fields) {
      onConfirm(fieldValues);
    } else {
      onConfirm();
    }
  };

  // Allow Enter key to confirm when dialog is open
  React.useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e) => {
      if (e.key === 'Enter') handleConfirmClick();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, isLoading, fieldValues]);

  const shouldShowNote =
    showWarningNote && warningNote && type !== 'info';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      isCentered
      size="md"
      aria-describedby={bodyId}
      closeOnOverlayClick={!isLoading}
    >
      <ModalOverlay backdropFilter="blur(1px)" />
      <ModalContent borderRadius="xl" overflow="hidden" boxShadow="xl">

        {/* ── Header ── */}
        <ModalHeader
          display="flex"
          alignItems="center"
          justifyContent="space-between"
          borderBottomWidth="1px"
          bg={"red.50"}
          borderColor="gray.100"
          py={4}
          px={5}
        >
          <Text fontSize="md" fontWeight="semibold" color="gray.800">
            {title}
          </Text>
          {/* CloseButton outside title flow — no overlap */}
          <ModalCloseButton
            position="relative"
            top="unset"
            right="unset"
            size="sm"
            isDisabled={isLoading}
          />
        </ModalHeader>

        {/* ── Body ── */}
        <ModalBody id={bodyId} py={6} px={5}>
          <VStack spacing={3} align="center" textAlign="center">
            <Icon
              as={config.icon}
              boxSize={10}
              color={config.iconColor}
              aria-hidden="true"
            />
            <Text color="gray.700" fontSize="sm" lineHeight="tall">
              {message}
            </Text>
            {shouldShowNote && (
              <Text fontSize="xs" color="gray.400" fontWeight="medium">
                {warningNote}
              </Text>
            )}
          </VStack>

          {visibleFields.length > 0 && (
          <VStack spacing={4} align="stretch" mt={5} textAlign="left">
            {visibleFields.map((field) => (
              <Box
                key={field.name}
                pl={field.nested ? 4 : 0}
                borderLeft={field.nested ? "2px solid" : "none"}
                borderColor="blue.200"
                ml={field.nested ? 1 : 0}
              >
                <FormControl isRequired={field.required}>
                  {field.label && (
                    <FormLabel
                      fontSize={field.nested ? "xs" : "sm"}
                      fontWeight="600"
                      color={field.nested ? "gray.500" : "gray.600"}
                    >
                      {field.label}
                    </FormLabel>
                  )}
                  <DynamicField
                    field={field}
                    value={fieldValues[field.name]}
                    onChange={(val) =>
                      setFieldValues((prev) => ({ ...prev, [field.name]: val }))
                    }
                  />
                </FormControl>
              </Box>
            ))}
          </VStack>
        )}
        </ModalBody>

        {/* ── Footer ── */}
        <ModalFooter borderTopWidth="1px" borderColor="gray.100" py={3} px={5}>
          <HStack spacing={2} justify="flex-end" w="full">
            <Button
              ref={cancelRef}        // focus trap lands here — correct a11y target
              variant="ghost"
              size="sm"
              onClick={onClose}
              isDisabled={isLoading}
              color="gray.600"
              borderRadius={"8px"}
              _hover={{ bg: 'gray.100' }}
            >
              {cancelText}
            </Button>
            <Button
              colorScheme={config.colorScheme}
              size="sm"
              px={4}
              borderRadius={"8px"}
              onClick={handleConfirmClick}
              isLoading={isLoading}
              isDisabled={isLoading || isBlockedByRequiredField}
              loadingText="Processing…"
            >
              {confirmText}
            </Button>
          </HStack>
        </ModalFooter>

      </ModalContent>
    </Modal>
  );
};

export default ConfirmDialog;