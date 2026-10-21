import React, { useEffect, useRef, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import {
  Box,
  Button,
  FormControl,
  FormErrorMessage,
  FormLabel,
  Icon,
  InputGroup,
  Link,
  Text,
  VStack,
} from "@chakra-ui/react";
import { FaArrowLeft, FaEnvelope } from "react-icons/fa";

import { MemoizedInput as Input } from "../../components/memoizedinput/memoizedinput";
import useNotify from "../../utils/notify";
import { forgotPassword } from "../../utils/api/auth";
import AuthLayout, {
  PRIMARY_BLUE,
  PRIMARY_BLUE_HOVER,
  inputStyles,
  primaryButtonProps,
} from "./AuthLayout";

const BackToLogin = () => (
  <Link
    as={RouterLink}
    to="/login"
    display="inline-flex"
    alignItems="center"
    justifyContent="center"
    gap={2}
    fontSize="sm"
    fontWeight="500"
    color={PRIMARY_BLUE}
    _hover={{ color: PRIMARY_BLUE_HOVER, textDecoration: "underline" }}
  >
    <Icon as={FaArrowLeft} boxSize={3} /> Back to sign in
  </Link>
);

const ForgotPassword = () => {
  const toast = useNotify();
  const emailRef = useRef(null);

  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [touched, setTouched] = useState(false);
  const [sent, setSent] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    emailRef.current?.focus();
  }, []);

  const validate = (value) => {
    if (!value.trim()) return "Email is required.";
    if (!/\S+@\S+\.\S+/.test(value)) return "Enter a valid email address.";
    return "";
  };

  const handleChange = (e) => {
    setEmail(e.target.value);
    if (touched) setError(validate(e.target.value));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const validationError = validate(email);
    setTouched(true);
    setError(validationError);
    if (validationError) return;

    setIsLoading(true);
    try {
      await forgotPassword(email.trim());
      setSent(true);
    } catch (err) {
      toast({
        title: "Could not send reset link",
        description: err.message || "Network Error",
        status: "error",
        duration: 5000,
        isClosable: true,
      });
    } finally {
      setIsLoading(false);
    }
  };

  if (sent) {
    return (
      <AuthLayout
        title="Check your email"
        subtitle="If that email is registered, we've sent a password reset link."
      >
        <VStack spacing={5} align="stretch">
          <Box
            bg="green.50"
            border="1px solid"
            borderColor="green.200"
            borderRadius="lg"
            p={3}
          >
            <Text fontSize="sm" color="green.700" lineHeight="1.6">
              The link expires in 30 minutes. Don&apos;t forget to check your
              spam folder.
            </Text>
          </Box>

          <Button
            {...primaryButtonProps}
            onClick={() => {
              setSent(false);
              setEmail("");
              setTouched(false);
            }}
          >
            Use a different email
          </Button>

          <Box textAlign="center">
            <BackToLogin />
          </Box>
        </VStack>
      </AuthLayout>
    );
  }

  const hasError = touched && !!error;

  return (
    <AuthLayout
      title="Forgot password?"
      subtitle="Enter your email and we'll send you a link to reset your password."
    >
      <form onSubmit={handleSubmit} noValidate>
        <VStack spacing={5} align="stretch">
          <FormControl isRequired isInvalid={hasError}>
            <FormLabel mb={2} fontSize="sm" fontWeight="500" color={PRIMARY_BLUE}>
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
                color={email ? PRIMARY_BLUE : "gray.400"}
                pointerEvents="none"
              />
              <Input
                ref={emailRef}
                name="email"
                type="email"
                value={email}
                onChange={handleChange}
                onBlur={() => {
                  setTouched(true);
                  setError(validate(email));
                }}
                placeholder="you@company.com"
                autoComplete="email"
                pl="40px"
                pr="12px"
                {...inputStyles(hasError)}
              />
            </InputGroup>

            <FormErrorMessage mt={1.5} fontSize="xs">
              {error}
            </FormErrorMessage>
          </FormControl>

          <Button
            type="submit"
            {...primaryButtonProps}
            isLoading={isLoading}
            isDisabled={isLoading}
            loadingText="Sending..."
          >
            Send reset link
          </Button>

          <Box textAlign="center">
            <BackToLogin />
          </Box>
        </VStack>
      </form>
    </AuthLayout>
  );
};

export default ForgotPassword;