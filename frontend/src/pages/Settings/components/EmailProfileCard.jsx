import React, { useEffect, useState } from "react";
import {
  Box,
  Card,
  CardBody,
  Checkbox,
  FormControl,
  FormLabel,
  Grid,
  HStack,
  IconButton,
  InputGroup,
  InputRightElement,
  NumberInput,
  NumberInputField,
  Text,
  Button,
} from "@chakra-ui/react";
import { FiEye, FiEyeOff, FiKey, FiMail, FiRefreshCw, FiServer } from "react-icons/fi";
import { MemoizedInput as Input } from "../../../components/memoizedinput/memoizedinput";
import { CARD_PROPS, FORM_LABEL_PROPS, INPUT_PROPS, EMAIL_PROFILE_KEYS } from "../Constants";
import { applyProfileSnapshot, getProfileSnapshot } from "../helpers";

const EmailProfileCard = ({
  profileKey,
  title,
  description,
  settings,
  updateSetting,
  syncAllProfiles,
  linkedSnapshot,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const displaySnapshot =
    syncAllProfiles && linkedSnapshot
      ? linkedSnapshot
      : getProfileSnapshot(settings, profileKey);
  const [draft, setDraft] = useState(() => displaySnapshot);

  useEffect(() => {
    if (isEditing) return;
    setDraft(displaySnapshot);
    setShowPassword(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displaySnapshot, isEditing]);

  const handleDone = () => {
    if (syncAllProfiles) {
      EMAIL_PROFILE_KEYS.forEach((key) =>
        applyProfileSnapshot(updateSetting, key, draft),
      );
    } else {
      applyProfileSnapshot(updateSetting, profileKey, draft);
    }
    setIsEditing(false);
    setShowPassword(false);
  };

  const handleCancel = () => {
    setDraft(getProfileSnapshot(settings, profileKey));
    setIsEditing(false);
    setShowPassword(false);
  };

  return (
    <Card {...CARD_PROPS}>
      <CardBody px={5} py={5}>
        <HStack justify="space-between" align="start" mb={4} gap={3}>
          <Box>
            <Text fontSize="15px" fontWeight="500" color="gray.600">
              {title}
            </Text>
            <Text fontSize="12px" color="gray.500" mt={1}>
              {description}
            </Text>
          </Box>
        </HStack>

        <Grid templateColumns={{ base: "1fr", md: "1fr 1fr" }} gap={4}>
          <FormControl>
            <FormLabel
              {...FORM_LABEL_PROPS}
              display="flex"
              alignItems="center"
              gap={2}
            >
              <FiMail size={12} /> Email
            </FormLabel>
            <Input
              {...INPUT_PROPS}
              type="email"
              isDisabled={!isEditing}
              value={isEditing ? draft.email : displaySnapshot.email}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, email: e.target.value }))
              }
              placeholder="smtp@example.com"
            />
          </FormControl>

          <FormControl>
            <FormLabel
              {...FORM_LABEL_PROPS}
              display="flex"
              alignItems="center"
              gap={2}
            >
              <FiKey size={12} /> Password
            </FormLabel>
            <InputGroup>
              <Input
                {...INPUT_PROPS}
                type={showPassword ? "text" : "password"}
                isDisabled={!isEditing}
                value={isEditing ? draft.password : displaySnapshot.password}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, password: e.target.value }))
                }
                placeholder="SMTP password"
              />
              <InputRightElement height="34px" width="2.5rem">
                <IconButton
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  icon={showPassword ? <FiEyeOff /> : <FiEye />}
                  size="xs"
                  variant="ghost"
                  isDisabled={!isEditing}
                  onClick={() => setShowPassword((prev) => !prev)}
                />
              </InputRightElement>
            </InputGroup>
          </FormControl>

          <FormControl>
            <FormLabel
              {...FORM_LABEL_PROPS}
              display="flex"
              alignItems="center"
              gap={2}
            >
              <FiServer size={12} /> Host
            </FormLabel>
            <Input
              {...INPUT_PROPS}
              isDisabled={!isEditing}
              value={isEditing ? draft.host : displaySnapshot.host}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, host: e.target.value }))
              }
              placeholder="smtp.mailhost.com"
            />
          </FormControl>

          <FormControl>
            <FormLabel
              {...FORM_LABEL_PROPS}
              display="flex"
              alignItems="center"
              gap={2}
            >
              <FiRefreshCw size={12} /> Port
            </FormLabel>
            <NumberInput
              isDisabled={!isEditing}
              value={isEditing ? draft.port : displaySnapshot.port}
              onChange={(value) =>
                setDraft((prev) => ({ ...prev, port: value }))
              }
              min={1}
              max={65535}
              keepWithinRange
              clampValueOnBlur={false}
            >
              <NumberInputField {...INPUT_PROPS} px={3} />
            </NumberInput>
          </FormControl>
          <FormControl>
            <HStack align="start" spacing={8} pt={1}>
              <Checkbox
                size="md"
                isDisabled={!isEditing}
                isChecked={
                  isEditing
                    ? Boolean(draft.secure)
                    : Boolean(displaySnapshot.secure)
                }
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, secure: e.target.checked }))
                }
                sx={{
                  "& .chakra-checkbox__control": {
                    borderRadius: "8px",
                  },
                  "& .chakra-checkbox__control[data-checked]": {
                    bg: "green.600",
                    borderColor: "green.600",
                    _hover: { bg: "green.700", borderColor: "green.700" },
                  },
                  "& .chakra-checkbox__label": {
                    fontSize: "13px",
                    fontWeight: "600",
                    color: "green.600",
                  },
                }}
              >
                Secure?
              </Checkbox>
              <Checkbox
                size="md"
                isDisabled={!isEditing}
                isChecked={
                  isEditing
                    ? Boolean(draft.certificateCheck)
                    : Boolean(displaySnapshot.certificateCheck)
                }
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    certificateCheck: e.target.checked,
                  }))
                }
                sx={{
                  "& .chakra-checkbox__control": {
                    borderRadius: "8px",
                  },
                  "& .chakra-checkbox__control[data-checked]": {
                    bg: "red.600",
                    borderColor: "red.600",
                    _hover: { bg: "red.700", borderColor: "red.700" },
                  },
                  "& .chakra-checkbox__label": {
                    fontSize: "13px",
                    fontWeight: "600",
                    color: "red.600",
                  },
                }}
              >
                Check certificate
              </Checkbox>
            </HStack>
          </FormControl>
        </Grid>

        <HStack mt={4} spacing={2} justify="flex-end">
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
              if (isEditing) {
                handleDone();
                return;
              }
              setIsEditing(true);
            }}
          >
            {isEditing ? "Done" : "Edit"}
          </Button>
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
      </CardBody>
    </Card>
  );
};

export default EmailProfileCard;