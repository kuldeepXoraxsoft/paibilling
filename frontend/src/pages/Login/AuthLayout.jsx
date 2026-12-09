import React, { useEffect, useState } from "react";
import {
  Box,
  Button,
  Center,
  Flex,
  FormControl,
  FormErrorMessage,
  FormHelperText,
  FormLabel,
  Icon,
  Image,
  InputGroup,
  InputRightElement,
  SlideFade,
  Text,
  usePrefersReducedMotion,
} from "@chakra-ui/react";
import { FaExclamationTriangle, FaEye, FaEyeSlash, FaLock } from "react-icons/fa";

import { MemoizedInput as Input } from "../../components/memoizedinput/memoizedinput";
import { useBranding, FALLBACK_LOGO } from "../../context/BrandingContext";

export const PRIMARY_BLUE = "#3182CE";
export const PRIMARY_BLUE_HOVER = "#2B6CB0";
export const PRIMARY_BLUE_ACTIVE = "#2C5282";

export const inputStyles = (hasError) => ({
  h: "44px",
  bg: "white",
  border: "1px solid",
  borderColor: hasError ? "red.400" : "gray.300",
  borderRadius: "lg",
  color: "gray.900",
  fontSize: "sm",
  _placeholder: { color: "gray.400" },
  _hover: { borderColor: hasError ? "red.400" : "gray.400" },
  _focus: {
    borderColor: hasError ? "red.500" : PRIMARY_BLUE,
    boxShadow: hasError
      ? "0 0 0 2px rgba(239,68,68,0.10)"
      : "0 0 0 2px rgba(49,130,206,0.12)",
    outline: "none",
  },
  transition: "all 0.15s",
});

export const primaryButtonProps = {
  width: "full",
  h: "44px",
  bg: PRIMARY_BLUE,
  color: "white",
  borderRadius: "lg",
  fontSize: "sm",
  fontWeight: "500",
  boxShadow: "sm",
  _hover: { bg: PRIMARY_BLUE_HOVER, _disabled: { bg: PRIMARY_BLUE } },
  _active: { bg: PRIMARY_BLUE_ACTIVE },
  _focus: { outline: "none", boxShadow: "0 0 0 2px rgba(49,130,206,0.25)" },
  _disabled: { opacity: 0.6, cursor: "not-allowed" },
  transition: "all 0.15s",
};

/* ---------- Shared field: label + icon + input + error/warning ---------- */
export const AuthField = React.forwardRef(
  ({ label, icon, error, touched, rightElement, warning, value, ...inputProps }, ref) => {
    const invalid = !!touched && !!error;

    return (
      <FormControl isRequired isInvalid={invalid}>
        <FormLabel mb={2} fontSize="sm" fontWeight="500" color={PRIMARY_BLUE}>
          {label}
        </FormLabel>

        <InputGroup>
          <Icon
            as={icon}
            position="absolute"
            left="14px"
            top="50%"
            transform="translateY(-50%)"
            zIndex={2}
            boxSize={4}
            color={value ? PRIMARY_BLUE : "gray.400"}
            pointerEvents="none"
          />
          <Input
            ref={ref}
            value={value}
            pl="40px"
            pr={rightElement ? "44px" : "12px"}
            aria-invalid={invalid}
            {...inputStyles(invalid)}
            {...inputProps}
          />
          {rightElement}
        </InputGroup>

        <FormErrorMessage mt={1.5} fontSize="xs">
          {error}
        </FormErrorMessage>

        {warning && !invalid && (
          <FormHelperText
            mt={1.5}
            fontSize="xs"
            color="orange.500"
            display="flex"
            alignItems="center"
            gap={1.5}
            role="status"
          >
            <Icon as={FaExclamationTriangle} boxSize={3} /> {warning}
          </FormHelperText>
        )}
      </FormControl>
    );
  }
);
AuthField.displayName = "AuthField";

/* ---------- Password field: eye toggle + Caps Lock warning ---------- */
export const PasswordField = React.forwardRef(({ onBlur, ...props }, ref) => {
  const [show, setShow] = useState(false);
  const [capsOn, setCapsOn] = useState(false);

  const checkCaps = (e) => setCapsOn(!!e.getModifierState?.("CapsLock"));

  return (
    <AuthField
      ref={ref}
      icon={FaLock}
      type={show ? "text" : "password"}
      onKeyDown={checkCaps}
      onKeyUp={checkCaps}
      onBlur={(e) => {
        setCapsOn(false);
        onBlur?.(e);
      }}
      warning={capsOn ? "Caps Lock is on" : null}
      rightElement={
        <InputRightElement h="44px" width="44px">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={show ? "Hide password" : "Show password"}
            onClick={() => setShow((v) => !v)}
            color="gray.400"
            _hover={{ bg: "transparent", color: PRIMARY_BLUE }}
            _active={{ bg: "transparent" }}
          >
            <Icon as={show ? FaEyeSlash : FaEye} boxSize={4} />
          </Button>
        </InputRightElement>
      }
      {...props}
    />
  );
});
PasswordField.displayName = "PasswordField";

/* ---------- Round status icon for success / error screens ---------- */
export const StatusIcon = ({ icon, colorScheme = "green" }) => (
  <Center
    mx="auto"
    mb={5}
    boxSize="56px"
    borderRadius="full"
    bg={`${colorScheme}.50`}
    color={`${colorScheme}.500`}
  >
    <Icon as={icon} boxSize={6} />
  </Center>
);

/* ---------- Branding (logo + company name from database) ---------- */
// If the uploaded logo URL is broken, fall back to the bundled one (same as Sidebar).
const useBrandLogo = () => {
  const { branding } = useBranding();
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    setLogoFailed(false);
  }, [branding.logoUrl]);

  return {
    companyName: branding.companyName || "",
    logoSrc: branding.logoUrl && !logoFailed ? branding.logoUrl : FALLBACK_LOGO,
    onLogoError: () => setLogoFailed(true),
  };
};

/* ---------- Static brand pieces (memoized) ---------- */
const BrandPanel = React.memo(() => {
  const { companyName, logoSrc, onLogoError } = useBrandLogo();

  return (
  <Box
    display={{ base: "none", lg: "flex" }}
    width="50%"
    position="relative"
    overflow="hidden"
    bg="gray.100"
  >
    <Box
      position="absolute"
      inset={0}
      backgroundImage="radial-gradient(circle at top right, rgba(49,130,206,0.16), transparent 35%), radial-gradient(circle at bottom left, rgba(148,163,184,0.08), transparent 30%)"
    />
    <Flex position="relative" zIndex={1} direction="column" width="100%" minH="100dvh" p={10} gap={8}>
      <Flex align="center" gap={3}>
        <Image
          src={logoSrc}
          alt={`${companyName} logo`}
          height={{ lg: "52px", xl: "70px" }}
          width="auto"
          maxW="220px"
          objectFit="contain"
          onError={onLogoError}
        />
        <Text fontSize="lg" fontWeight="600" letterSpacing="-0.02em" color={PRIMARY_BLUE}>
          {companyName}
        </Text>
      </Flex>

      <Box maxW="540px">
        <Text
          mb={3}
          fontSize="sm"
          fontWeight="600"
          textTransform="uppercase"
          letterSpacing="0.2em"
          color="gray.400"
        >
          Billing & Operations Platform
        </Text>
        <Text
          fontSize={{ lg: "3xl", xl: "4xl" }}
          fontWeight="600"
          lineHeight="1.15"
          letterSpacing="-0.03em"
          color={PRIMARY_BLUE}
        >
          Manage accounts, invoices, reports and monitoring in one place.
        </Text>
      </Box>

      <Flex flex="1" align="center" justify="center" minH={0}>
        <picture>
          <source srcSet="/login-showcase.webp" type="image/webp" />
          <Image
            src="/login-showcase.png"
            alt={`${companyName} dashboard, invoicing, SOA and account exposure preview`}
            maxH="calc(100dvh - 340px)"
            maxW="100%"
            objectFit="contain"
            loading="eager"
            fetchpriority="high"
            draggable={false}
          />
        </picture>
      </Flex>
    </Flex>
  </Box>
  );
});
BrandPanel.displayName = "BrandPanel";

const MobileLogo = React.memo(() => {
  const { companyName, logoSrc, onLogoError } = useBrandLogo();

  return (
    <Flex display={{ base: "flex", lg: "none" }} mb={8} align="center" justify="center" gap={3}>
      <Image
        src={logoSrc}
        alt={`${companyName} logo`}
        height="48px"
        width="auto"
        maxW="200px"
        objectFit="contain"
        onError={onLogoError}
      />
      <Text fontSize="lg" fontWeight="600" color={PRIMARY_BLUE}>
        {companyName}
      </Text>
    </Flex>
  );
});
MobileLogo.displayName = "MobileLogo";

/* ---------- Layout ---------- */
const AuthLayout = ({ title, subtitle, icon, children }) => {
  const reduceMotion = usePrefersReducedMotion();
  const { branding } = useBranding();

  return (
    <Box minH="100dvh" bg="gray.50">
      <Flex minH="100dvh">
        <BrandPanel />

        <Center flex="1" px={{ base: 5, sm: 8 }} py={10}>
          <Box width="100%" maxW="440px">
            <MobileLogo />

            <SlideFade in offsetY={reduceMotion ? 0 : "12px"} transition={{ enter: { duration: 0.25 } }}>
              <Box
                bg="white"
                border="1px solid"
                borderColor="gray.200"
                borderRadius="2xl"
                p={{ base: 6, sm: 9 }}
                boxShadow="sm"
              >
                <Box mb={8} textAlign="center">
                  {icon}
                  <Text as="h1" fontSize="2xl" fontWeight="700" letterSpacing="-0.025em" color={PRIMARY_BLUE}>
                    {title}
                  </Text>
                  {subtitle && (
                    <Text mt={1} fontSize="sm" lineHeight="1.6" color="gray.500">
                      {subtitle}
                    </Text>
                  )}
                </Box>

                {children}
              </Box>
            </SlideFade>

            <Text mt={6} textAlign="center" fontSize="xs" color="gray.400">
              &copy; {new Date().getFullYear()} {branding.companyName} &middot; Secure access to your billing and operations platform
            </Text>
          </Box>
        </Center>
      </Flex>
    </Box>
  );
};

export default AuthLayout;