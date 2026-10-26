import React, { useEffect, useRef, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Box, Button, Icon, Link, Text, VStack } from "@chakra-ui/react";
import { FaArrowLeft, FaCheckCircle, FaEnvelope } from "react-icons/fa";

import useNotify from "../../utils/notify";
import { forgotPassword } from "../../utils/api/auth";
import AuthLayout, {
  AuthField,
  StatusIcon,
  PRIMARY_BLUE,
  PRIMARY_BLUE_HOVER,
  primaryButtonProps,
} from "./AuthLayout";

const RESEND_SECONDS = 60;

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

const validate = (value) => {
  if (!value.trim()) return "Email is required.";
  if (!/\S+@\S+\.\S+/.test(value)) return "Enter a valid email address.";
  return "";
};

const ForgotPassword = () => {
  const toast = useNotify();
  const emailRef = useRef(null);

  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [touched, setTouched] = useState(false);
  const [sent, setSent] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    emailRef.current?.focus();
  }, []);

  // Resend countdown
  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const sendLink = async ({ isResend = false } = {}) => {
    setIsLoading(true);
    try {
      await forgotPassword(email.trim());
      setSent(true);
      setCooldown(RESEND_SECONDS);
      if (isResend) {
        toast({ title: "Reset link sent again", status: "success", duration: 3000, isClosable: true });
      }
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

  const handleChange = (e) => {
    setEmail(e.target.value);
    if (touched) setError(validate(e.target.value));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const validationError = validate(email);
    setTouched(true);
    setError(validationError);
    if (validationError) return emailRef.current?.focus();
    sendLink();
  };

  /* ---------- Sent ---------- */
  if (sent) {
    return (
      <AuthLayout
        icon={<StatusIcon icon={FaCheckCircle} />}
        title="Check your email"
        subtitle="If that email is registered, we've sent a password reset link."
      >
        <VStack spacing={5} align="stretch">
          <Box bg="green.50" border="1px solid" borderColor="green.200" borderRadius="lg" p={3}>
            <Text fontSize="sm" color="green.700" lineHeight="1.6">
              Sent to <strong>{email.trim()}</strong>. The link expires in 30 minutes. Don&apos;t forget to
              check your spam folder.
            </Text>
          </Box>

          <Button
            {...primaryButtonProps}
            onClick={() => sendLink({ isResend: true })}
            isLoading={isLoading}
            isDisabled={cooldown > 0 || isLoading}
            loadingText="Sending..."
          >
            {cooldown > 0 ? `Resend link in ${cooldown}s` : "Resend link"}
          </Button>

          <Box textAlign="center">
            <Link
              as="button"
              type="button"
              fontSize="sm"
              color="gray.500"
              onClick={() => {
                setSent(false);
                setEmail("");
                setTouched(false);
                setError("");
                setCooldown(0);
              }}
              _hover={{ color: PRIMARY_BLUE, textDecoration: "underline" }}
            >
              Use a different email
            </Link>
          </Box>

          <Box textAlign="center">
            <BackToLogin />
          </Box>
        </VStack>
      </AuthLayout>
    );
  }

  /* ---------- Form ---------- */
  return (
    <AuthLayout
      title="Forgot password?"
      subtitle="Enter your email and we'll send you a link to reset your password."
    >
      <form onSubmit={handleSubmit} noValidate>
        <VStack spacing={5} align="stretch">
          <AuthField
            ref={emailRef}
            label="Email address"
            icon={FaEnvelope}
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
            error={error}
            touched={touched}
          />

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