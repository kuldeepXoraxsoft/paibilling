import React, { useEffect, useRef, useState } from "react";

import { useAuth } from "../context/AuthContext";
import { useNavigate } from "react-router-dom";

import {
  Box,
  Button,
  Center,
  FormControl,
  FormLabel,
  VStack,
  Text,
  Link,
  Icon,
  Checkbox,
  InputGroup,
  InputRightElement,
  Flex,
  Image,
  FormErrorMessage,
} from "@chakra-ui/react";

import useNotify from "../utils/notify";

import {
  MemoizedInput as Input,
} from "../components/memoizedinput/memoizedinput";

import {
  FaEnvelope,
  FaLock,
  FaEye,
  FaEyeSlash,
} from "react-icons/fa";

const PRIMARY_BLUE = "#3182CE";
const PRIMARY_BLUE_HOVER = "#2B6CB0";
const PRIMARY_BLUE_ACTIVE = "#2C5282";

const validate = (email, password) => {
  const errors = {};

  if (!email.trim()) {
    errors.email = "Email is required.";
  } else if (!/\S+@\S+\.\S+/.test(email)) {
    errors.email = "Enter a valid email address.";
  }

  if (!password) {
    errors.password = "Password is required.";
  } else if (password.length < 6) {
    errors.password = "Password must be at least 6 characters.";
  }

  return errors;
};

const LoginPage = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const toast = useNotify();

  const emailRef = useRef(null);

  const [formData, setFormData] = useState({
    email: "",
    password: "",
    rememberMe: false,
  });

  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const [fieldErrors, setFieldErrors] = useState({});
  const [touched, setTouched] = useState({});

  useEffect(() => {
    emailRef.current?.focus();
  }, []);

  const handleChange = (e) => {
    const {
      name,
      value,
      type,
      checked,
    } = e.target;

    const newValue =
      type === "checkbox" ? checked : value;

    setFormData((prev) => ({
      ...prev,
      [name]: newValue,
    }));

    if (touched[name]) {
      const errors = validate(
        name === "email"
          ? newValue
          : formData.email,
        name === "password"
          ? newValue
          : formData.password
      );

      setFieldErrors((prev) => ({
        ...prev,
        [name]: errors[name],
      }));
    }
  };

  const handleBlur = (e) => {
    const { name } = e.target;

    setTouched((prev) => ({
      ...prev,
      [name]: true,
    }));

    const errors = validate(
      formData.email,
      formData.password
    );

    setFieldErrors((prev) => ({
      ...prev,
      [name]: errors[name],
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const errors = validate(
      formData.email,
      formData.password
    );

    setTouched({
      email: true,
      password: true,
    });

    setFieldErrors(errors);

    if (Object.keys(errors).length > 0) {
      return;
    }

    setIsLoading(true);

    try {
      await login(
        formData.email,
        formData.password,
        formData.rememberMe
      );

      navigate("/");

      toast({
        title: "Login successful",
        status: "success",
        duration: 3000,
        isClosable: true,
      });
    } catch (error) {
      console.error("Login error:", error);

      toast({
        title: "Login failed",
        description:
          error?.response?.data?.message ||
          error?.response?.data?.error ||
          "Invalid email or password. Please try again.",
        status: "error",
        duration: 5000,
        isClosable: true,
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Box
      minH="100vh"
      bg="gray.50"
    >
      <Flex minH="100vh">

        {/* ================= LEFT PANEL ================= */}
        <Box
          display={{
            base: "none",
            lg: "flex",
          }}
          width="50%"
          position="relative"
          overflow="hidden"
          bg="gray.950"
        >
          {/* Background */}
          <Box
            position="absolute"
            inset={0}
            bg="
              radial-gradient(
                circle at top right,
                rgba(49,130,206,0.16),
                transparent 35%
              ),
              radial-gradient(
                circle at bottom left,
                rgba(148,163,184,0.08),
                transparent 30%
              )
            "
          />

          <Flex
            position="relative"
            zIndex={1}
            direction="column"
            justify="space-between"
            width="100%"
            minH="100vh"
            p={{
              lg: 12,
              xl: 16,
            }}
          >

            {/* Logo */}
            <Flex
              align="center"
              gap={3}
            >
              <Image
                src="./Cyvora.png"
                alt="Cyvora LLC"
                height={{
                  lg: "52px",
                  xl: "58px",
                }}
                width="auto"
                maxW="220px"
                objectFit="contain"
              />

              <Text
                fontSize="lg"
                fontWeight="600"
                letterSpacing="-0.02em"
                color={PRIMARY_BLUE}
              >
                Cyvora LLC
              </Text>
            </Flex>

            {/* Main Content */}
            <Box maxW="540px">

              <Text
                mb={4}
                fontSize="sm"
                fontWeight="600"
                textTransform="uppercase"
                letterSpacing="0.2em"
                color="gray.400"
              >
                Billing & Operations Platform
              </Text>

              <Text
                fontSize={{
                  lg: "4xl",
                  xl: "5xl",
                }}
                fontWeight="600"
                lineHeight="1.15"
                letterSpacing="-0.03em"
                color={PRIMARY_BLUE}
              >
                Manage accounts, invoices,
                reports and monitoring
                in one place.
              </Text>

              <Text
                mt={6}
                maxW="450px"
                fontSize="md"
                lineHeight="1.75"
                color="gray.400"
              >
                Centralize your billing operations,
                track invoices, monitor account activity,
                and access detailed reports from a
                single workspace.
              </Text>

              {/* Features */}
              <Flex
                mt={10}
                maxW="470px"
                borderTop="1px solid"
                borderColor="whiteAlpha.200"
                pt={6}
                gap={{
                  lg: 8,
                  xl: 12,
                }}
              >

                <Box>
                  <Text
                    fontSize="lg"
                    fontWeight="600"
                    color={PRIMARY_BLUE}
                  >
                    Billing
                  </Text>

                  <Text
                    mt={1}
                    fontSize="xs"
                    color="gray.500"
                  >
                    Streamlined billing operations
                  </Text>
                </Box>

                <Box>
                  <Text
                    fontSize="lg"
                    fontWeight="600"
                    color={PRIMARY_BLUE}
                  >
                    Invoices
                  </Text>

                  <Text
                    mt={1}
                    fontSize="xs"
                    color="gray.500"
                  >
                    Manage invoices with ease
                  </Text>
                </Box>

                <Box>
                  <Text
                    fontSize="lg"
                    fontWeight="600"
                    color={PRIMARY_BLUE}
                  >
                    Reports
                  </Text>

                  <Text
                    mt={1}
                    fontSize="xs"
                    color="gray.500"
                  >
                    Insights for better decisions
                  </Text>
                </Box>

              </Flex>
            </Box>

            {/* Footer */}
            <Text
              fontSize="xs"
              color="gray.600"
            >
              © {new Date().getFullYear()} Cyvora LLC.
              All rights reserved.
            </Text>

          </Flex>
        </Box>

        {/* ================= RIGHT PANEL ================= */}
        <Center
          flex="1"
          px={{
            base: 5,
            sm: 8,
          }}
          py={10}
        >
          <Box
            width="100%"
            maxW="440px"
          >

            {/* Mobile Logo */}
            <Flex
              display={{
                base: "flex",
                lg: "none",
              }}
              mb={10}
              align="center"
              justify="center"
              gap={3}
            >
              <Image
                src="./Cyvora.png"
                alt="Cyvora LLC"
                height="52px"
                width="auto"
                maxW="200px"
                objectFit="contain"
              />

              <Text
                fontSize="lg"
                fontWeight="600"
                color={PRIMARY_BLUE}
              >
                Cyvora LLC
              </Text>
            </Flex>

            {/* Login Card */}
            <Box
              bg="white"
              border="1px solid"
              borderColor="gray.200"
              borderRadius="2xl"
              p={{
                base: 7,
                sm: 9,
              }}
              boxShadow="sm"
            >

              {/* Heading */}
              <Box mb={8} textAlign={"center"}>
                <Text 
                  fontSize="2xl"
                  fontWeight="700"
                  letterSpacing="-0.025em"
                  color="blue.600"
                >
                  Welcome back
                </Text>
                <Text
                    fontSize="sm"
                    lineHeight="1.6"
                    color="gray.400"
                  >
                    Sign in to access your Cyvora
                    billing workspace.
                  </Text>
               
              </Box>

              {/* Form */}
              <form
                onSubmit={handleSubmit}
                noValidate
              >
                <VStack
                  spacing={5}
                  align="stretch"
                >

                  {/* Email */}
                  <FormControl
                    isRequired
                    isInvalid={
                      touched.email &&
                      !!fieldErrors.email
                    }
                  >
                    <FormLabel
                      mb={2}
                      fontSize="sm"
                      fontWeight="500"
                      color="gray.700"
                    >
                      Email address
                    </FormLabel>

                    <InputGroup>

                      <Icon
                        as={FaEnvelope}
                        position="absolute"
                        left="14px"
                        top="50%"
                        transform="translateY(-50%)"
                        zIndex={2}
                        boxSize={4}
                        color={
                          formData.email
                            ? PRIMARY_BLUE
                            : "gray.400"
                        }
                        pointerEvents="none"
                      />

                      <Input
                        ref={emailRef}
                        name="email"
                        type="email"
                        value={formData.email}
                        onChange={handleChange}
                        onBlur={handleBlur}
                        placeholder="you@company.com"
                        autoComplete="email"
                        h="44px"
                        pl="40px"
                        pr="12px"
                        bg="white"
                        border="1px solid"
                        borderColor={
                          touched.email &&
                          fieldErrors.email
                            ? "red.400"
                            : "gray.300"
                        }
                        borderRadius="lg"
                        color="gray.900"
                        fontSize="sm"
                        _placeholder={{
                          color: "gray.400",
                        }}
                        _hover={{
                          borderColor:
                            touched.email &&
                            fieldErrors.email
                              ? "red.400"
                              : "gray.400",
                        }}
                        _focus={{
                          borderColor:
                            touched.email &&
                            fieldErrors.email
                              ? "red.500"
                              : PRIMARY_BLUE,
                          boxShadow:
                            touched.email &&
                            fieldErrors.email
                              ? "0 0 0 2px rgba(239,68,68,0.10)"
                              : "0 0 0 2px rgba(49,130,206,0.12)",
                          outline: "none",
                        }}
                        transition="all 0.15s"
                      />

                    </InputGroup>

                    <FormErrorMessage
                      mt={1.5}
                      fontSize="xs"
                    >
                      {fieldErrors.email}
                    </FormErrorMessage>

                  </FormControl>

                  {/* Password */}
                  <FormControl
                    isRequired
                    isInvalid={
                      touched.password &&
                      !!fieldErrors.password
                    }
                  >
                    <FormLabel
                      mb={2}
                      fontSize="sm"
                      fontWeight="500"
                      color="gray.700"
                    >
                      Password
                    </FormLabel>

                    <InputGroup>

                      <Icon
                        as={FaLock}
                        position="absolute"
                        left="14px"
                        top="50%"
                        transform="translateY(-50%)"
                        zIndex={2}
                        boxSize={4}
                        color={
                          formData.password
                            ? PRIMARY_BLUE
                            : "gray.400"
                        }
                        pointerEvents="none"
                      />

                      <Input
                        name="password"
                        type={
                          showPassword
                            ? "text"
                            : "password"
                        }
                        value={formData.password}
                        onChange={handleChange}
                        onBlur={handleBlur}
                        placeholder="Enter your password"
                        autoComplete="current-password"
                        h="44px"
                        pl="40px"
                        pr="44px"
                        bg="white"
                        border="1px solid"
                        borderColor={
                          touched.password &&
                          fieldErrors.password
                            ? "red.400"
                            : "gray.300"
                        }
                        borderRadius="lg"
                        color="gray.900"
                        fontSize="sm"
                        _placeholder={{
                          color: "gray.400",
                        }}
                        _hover={{
                          borderColor:
                            touched.password &&
                            fieldErrors.password
                              ? "red.400"
                              : "gray.400",
                        }}
                        _focus={{
                          borderColor:
                            touched.password &&
                            fieldErrors.password
                              ? "red.500"
                              : PRIMARY_BLUE,
                          boxShadow:
                            touched.password &&
                            fieldErrors.password
                              ? "0 0 0 2px rgba(239,68,68,0.10)"
                              : "0 0 0 2px rgba(49,130,206,0.12)",
                          outline: "none",
                        }}
                        transition="all 0.15s"
                      />

                      <InputRightElement
                        h="44px"
                        width="44px"
                      >
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={
                            showPassword
                              ? "Hide password"
                              : "Show password"
                          }
                          onClick={() =>
                            setShowPassword(
                              (value) => !value
                            )
                          }
                          color="gray.400"
                          _hover={{
                            bg: "transparent",
                            color: PRIMARY_BLUE,
                          }}
                          _active={{
                            bg: "transparent",
                          }}
                        >
                          <Icon
                            as={
                              showPassword
                                ? FaEyeSlash
                                : FaEye
                            }
                            boxSize={4}
                          />
                        </Button>
                      </InputRightElement>

                    </InputGroup>

                    <FormErrorMessage
                      mt={1.5}
                      fontSize="xs"
                    >
                      {fieldErrors.password}
                    </FormErrorMessage>

                  </FormControl>

                  {/* Remember / Forgot */}
                  <Flex
                    align="center"
                    justify="space-between"
                  >

                    <Checkbox
                      name="rememberMe"
                      isChecked={
                        formData.rememberMe
                      }
                      onChange={handleChange}
                      colorScheme="blue"
                      size="md"
                    >
                      <Text
                        fontSize="sm"
                        color="gray.600"
                      >
                        Remember me
                      </Text>
                    </Checkbox>

                    <Link
                      href="/forgot-password"
                      fontSize="sm"
                      fontWeight="500"
                      color={PRIMARY_BLUE}
                      _hover={{
                        color: PRIMARY_BLUE_HOVER,
                        textDecoration: "underline",
                      }}
                    >
                      Forgot password?
                    </Link>

                  </Flex>

                  {/* Sign In */}
                  <Button
                    type="submit"
                    width="full"
                    h="44px"
                    bg={PRIMARY_BLUE}
                    color="white"
                    borderRadius="lg"
                    fontSize="sm"
                    fontWeight="500"
                    isLoading={isLoading}
                    isDisabled={isLoading}
                    loadingText="Signing in..."
                    boxShadow="sm"
                    _hover={{
                      bg: PRIMARY_BLUE_HOVER,
                    }}
                    _active={{
                      bg: PRIMARY_BLUE_ACTIVE,
                    }}
                    _focus={{
                      outline: "none",
                      boxShadow:
                        "0 0 0 2px rgba(49,130,206,0.25)",
                    }}
                    _disabled={{
                      opacity: 0.6,
                      cursor: "not-allowed",
                    }}
                    transition="all 0.15s"
                  >
                    Sign in
                  </Button>

                </VStack>
              </form>

            </Box>

            {/* Bottom Text */}
            <Text
              mt={6}
              textAlign="center"
              fontSize="xs"
              color="gray.400"
            >
              Secure access to your Cyvora billing
              and operations platform
            </Text>

          </Box>
        </Center>

      </Flex>
    </Box>
  );
};

export default LoginPage;
