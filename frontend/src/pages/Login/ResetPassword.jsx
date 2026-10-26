import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link as RouterLink, useNavigate, useSearchParams } from "react-router-dom";
import { Box, Button, Flex, Icon, Link, Text, VStack } from "@chakra-ui/react";
import { FaArrowLeft, FaCheckCircle, FaExclamationTriangle } from "react-icons/fa";

import useNotify from "../../utils/notify";
import { resetPassword } from "../../utils/api/auth";
import AuthLayout, {
  PasswordField,
  StatusIcon,
  PRIMARY_BLUE,
  PRIMARY_BLUE_HOVER,
  primaryButtonProps,
} from "./AuthLayout";

const MIN_LENGTH = 8; // backend also requires 8

const validate = ({ password, confirm }) => {
  const errors = {};
  if (!password) errors.password = "Password is required.";
  else if (password.length < MIN_LENGTH) errors.password = `Password must be at least ${MIN_LENGTH} characters.`;

  if (!confirm) errors.confirm = "Please confirm your password.";
  else if (password !== confirm) errors.confirm = "Passwords do not match.";
  return errors;
};

const STRENGTH_LEVELS = [
  { label: "Too short", color: "gray" },
  { label: "Weak", color: "red" },
  { label: "Fair", color: "orange" },
  { label: "Good", color: "blue" },
  { label: "Strong", color: "green" },
];

const getStrength = (p) => {
  if (!p || p.length < MIN_LENGTH) return { score: 0, ...STRENGTH_LEVELS[0] };
  let score = 1;
  if (p.length >= 12) score += 1;
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) score += 1;
  if (/\d/.test(p) && /[^A-Za-z0-9]/.test(p)) score += 1;
  return { score, ...STRENGTH_LEVELS[score] };
};

const StrengthMeter = ({ password }) => {
  const { score, label, color } = useMemo(() => getStrength(password), [password]);
  if (!password) return null;

  return (
    <Box mt={-2} aria-live="polite">
      <Flex gap={1.5}>
        {[1, 2, 3, 4].map((i) => (
          <Box
            key={i}
            flex="1"
            h="4px"
            borderRadius="full"
            bg={i <= score ? `${color}.400` : "gray.200"}
            transition="background 0.2s"
          />
        ))}
      </Flex>
      <Text mt={1.5} fontSize="xs" color={`${color}.600`}>
        Password strength: {label}
      </Text>
    </Box>
  );
};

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

const ResetPassword = () => {
  const navigate = useNavigate();
  const toast = useNotify();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");

  const passwordRef = useRef(null);
  const confirmRef = useRef(null);

  const [formData, setFormData] = useState({ password: "", confirm: "" });
  const [touched, setTouched] = useState({});
  const [fieldErrors, setFieldErrors] = useState({});
  const [isLoading, setIsLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [linkInvalid, setLinkInvalid] = useState(false);

  useEffect(() => {
    passwordRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!done) return undefined;
    const timer = setTimeout(() => navigate("/login", { replace: true }), 2500);
    return () => clearTimeout(timer);
  }, [done, navigate]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    const next = { ...formData, [name]: value };
    setFormData(next);

    const errors = validate(next);
    setFieldErrors((prev) => ({
      ...prev,
      ...(touched[name] ? { [name]: errors[name] } : {}),
      // changing password also refreshes the confirm error
      ...(name === "password" && touched.confirm ? { confirm: errors.confirm } : {}),
    }));
  };

  const handleBlur = (e) => {
    const { name } = e.target;
    setTouched((prev) => ({ ...prev, [name]: true }));
    setFieldErrors((prev) => ({ ...prev, [name]: validate(formData)[name] }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const errors = validate(formData);
    setTouched({ password: true, confirm: true });
    setFieldErrors(errors);
    if (errors.password) return passwordRef.current?.focus();
    if (errors.confirm) return confirmRef.current?.focus();

    setIsLoading(true);
    try {
      await resetPassword(token, formData.password);
      toast({
        title: "Password updated",
        description: "You can now sign in with your new password.",
        status: "success",
        duration: 4000,
        isClosable: true,
      });
      setDone(true);
    } catch (err) {
      if (err.status === 400 && /invalid|expired/i.test(err.message)) {
        setLinkInvalid(true);
      } else {
        toast({
          title: "Could not reset password",
          description: err.message || "Network Error",
          status: "error",
          duration: 5000,
          isClosable: true,
        });
      }
    } finally {
      setIsLoading(false);
    }
  };

  /* ---------- Missing / invalid / expired link ---------- */
  if (!token || linkInvalid) {
    return (
      <AuthLayout
        icon={<StatusIcon icon={FaExclamationTriangle} colorScheme="red" />}
        title="Link expired or invalid"
        subtitle="This password reset link is invalid, expired or has already been used."
      >
        <VStack spacing={5} align="stretch">
          <Button as={RouterLink} to="/forgot-password" {...primaryButtonProps}>
            Request a new link
          </Button>
          <Box textAlign="center">
            <BackToLogin />
          </Box>
        </VStack>
      </AuthLayout>
    );
  }

  /* ---------- Success ---------- */
  if (done) {
    return (
      <AuthLayout
        icon={<StatusIcon icon={FaCheckCircle} />}
        title="Password updated"
        subtitle="You can now sign in with your new password."
      >
        <VStack spacing={5} align="stretch">
          <Box bg="green.50" border="1px solid" borderColor="green.200" borderRadius="lg" p={3}>
            <Text fontSize="sm" color="green.700">
              Redirecting you to the sign in page...
            </Text>
          </Box>
          <Button as={RouterLink} to="/login" {...primaryButtonProps}>
            Go to sign in
          </Button>
        </VStack>
      </AuthLayout>
    );
  }

  /* ---------- Form ---------- */
  return (
    <AuthLayout title="Set a new password" subtitle="Choose a strong password you haven't used before.">
      <form onSubmit={handleSubmit} noValidate>
        <VStack spacing={5} align="stretch">
          <PasswordField
            ref={passwordRef}
            label="New password"
            name="password"
            value={formData.password}
            onChange={handleChange}
            onBlur={handleBlur}
            placeholder="At least 8 characters"
            autoComplete="new-password"
            error={fieldErrors.password}
            touched={touched.password}
          />

          <StrengthMeter password={formData.password} />

          <PasswordField
            ref={confirmRef}
            label="Confirm password"
            name="confirm"
            value={formData.confirm}
            onChange={handleChange}
            onBlur={handleBlur}
            placeholder="Re-enter your new password"
            autoComplete="new-password"
            error={fieldErrors.confirm}
            touched={touched.confirm}
          />

          <Button
            type="submit"
            {...primaryButtonProps}
            isLoading={isLoading}
            isDisabled={isLoading}
            loadingText="Updating..."
          >
            Reset password
          </Button>

          <Box textAlign="center">
            <BackToLogin />
          </Box>
        </VStack>
      </form>
    </AuthLayout>
  );
};

export default ResetPassword;