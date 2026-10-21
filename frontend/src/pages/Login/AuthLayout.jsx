import React from "react";
import { Box, Center, Flex, Image, Text } from "@chakra-ui/react";

export const PRIMARY_BLUE = "#3182CE";
export const PRIMARY_BLUE_HOVER = "#2B6CB0";
export const PRIMARY_BLUE_ACTIVE = "#2C5282";

// Same input look as LoginPage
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

// Same primary button look as LoginPage
export const primaryButtonProps = {
  width: "full",
  h: "44px",
  bg: PRIMARY_BLUE,
  color: "white",
  borderRadius: "lg",
  fontSize: "sm",
  fontWeight: "500",
  boxShadow: "sm",
  _hover: { bg: PRIMARY_BLUE_HOVER },
  _active: { bg: PRIMARY_BLUE_ACTIVE },
  _focus: { outline: "none", boxShadow: "0 0 0 2px rgba(49,130,206,0.25)" },
  _disabled: { opacity: 0.6, cursor: "not-allowed" },
  transition: "all 0.15s",
};

const BrandPanel = React.memo(() => (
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
    <Flex
      position="relative"
      zIndex={1}
      direction="column"
      width="100%"
      minH="100vh"
      p={10}
      gap={8}
    >
      <Flex align="center" gap={3}>
        <Image
          src="/Cyvora.png"
          alt="Cyvora LLC"
          height={{ lg: "52px", xl: "70px" }}
          width="auto"
          maxW="220px"
          objectFit="contain"
        />
        <Text fontSize="lg" fontWeight="600" letterSpacing="-0.02em" color={PRIMARY_BLUE}>
          Cyvora LLC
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
            alt="Cyvora dashboard, invoicing, SOA and account exposure preview"
            maxH="calc(100vh - 340px)"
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
));

const MobileLogo = React.memo(() => (
  <Flex
    display={{ base: "flex", lg: "none" }}
    mb={10}
    align="center"
    justify="center"
    gap={3}
  >
    <Image src="/Cyvora.png" alt="Cyvora LLC" height="52px" width="auto" maxW="200px" objectFit="contain" />
    <Text fontSize="lg" fontWeight="600" color={PRIMARY_BLUE}>
      Cyvora LLC
    </Text>
  </Flex>
));

const AuthLayout = ({ title, subtitle, children }) => (
  <Box minH="100vh" bg="gray.50">
    <Flex minH="100vh">
      <BrandPanel />

      <Center flex="1" px={{ base: 5, sm: 8 }} py={10}>
        <Box width="100%" maxW="440px">
          <MobileLogo />

          <Box
            bg="white"
            border="1px solid"
            borderColor="gray.200"
            borderRadius="2xl"
            p={{ base: 7, sm: 9 }}
            boxShadow="sm"
          >
            <Box mb={8} textAlign="center">
              <Text fontSize="2xl" fontWeight="700" letterSpacing="-0.025em" color={PRIMARY_BLUE}>
                {title}
              </Text>
              {subtitle && (
                <Text mt={1} fontSize="sm" lineHeight="1.6" color="gray.400">
                  {subtitle}
                </Text>
              )}
            </Box>

            {children}
          </Box>

          <Text mt={6} textAlign="center" fontSize="xs" color="gray.400">
            Secure access to your Cyvora billing and operations platform
          </Text>
        </Box>
      </Center>
    </Flex>
  </Box>
);

export default AuthLayout;